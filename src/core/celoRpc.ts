import {
  ALLOWED_OUTBOUND_HOSTS,
  CELO_RPC_URL,
  CONTRACTS,
  SETTLEMENT_ASSETS,
} from './constants';
import { decodeErc8021Suffix } from './erc8021';

// Transfer(address,address,uint256)
const ERC20_TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
// balanceOf(address) = 0x70a08231
const SELECTOR_BALANCE_OF = '0x70a08231';

export interface AgentTrustProfile {
  address: `0x${string}`;
  tier: 'self_verified' | 'erc8004_registered' | 'unverified';
  selfAgentBalance: number;
  erc8004Balance: number;
  usdtBalanceRaw: string;
  usdcBalanceRaw: string;
  celoBalanceWei: string;
  checkedAtBlock: number;
  spreadBps: number;
  quoteFeeUsdtRaw: string;
  quoteFeeUsd: string;
  rateLimitPerMin: number;
  institutionalAllowed: boolean;
}

export interface ContractStatus {
  name: string;
  address: `0x${string}`;
  deployed: boolean;
  codeBytes: number;
}

export interface VerifiedPaymentReceipt {
  valid: boolean;
  txHash: `0x${string}`;
  blockNumber: number | null;
  from: string | null;
  toToken: string;
  recipient: string;
  amountRaw: string;
  erc8021Codes: string[];
  reason?: string;
}

function assertAllowedUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' || !ALLOWED_OUTBOUND_HOSTS.has(parsed.hostname)) {
    throw new Error(`Blocked non-allowlisted outbound host: ${parsed.hostname}`);
  }
  return parsed;
}

export function isEvmAddress(value: string): value is `0x${string}` {
  return /^0x[0-9a-fA-F]{40}$/.test(value);
}

export function isTxHash(value: string): value is `0x${string}` {
  return /^0x[0-9a-fA-F]{64}$/.test(value);
}

function encodeAddressArg(address: string): string {
  return address.slice(2).toLowerCase().padStart(64, '0');
}

function parseHexUint(hexValue: unknown): bigint {
  if (typeof hexValue !== 'string' || !hexValue.startsWith('0x') || hexValue === '0x') {
    return 0n;
  }
  return BigInt(hexValue);
}

export async function celoRpcCall<T = unknown>(
  method: string,
  params: unknown[],
  rpcUrl: string = CELO_RPC_URL,
  fetchFn: typeof fetch = fetch,
): Promise<T> {
  assertAllowedUrl(rpcUrl);
  const res = await fetchFn(rpcUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'pesopulse-worker/1.0',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) {
    throw new Error(`Celo RPC HTTP ${res.status}`);
  }
  const payload = (await res.json()) as { result?: T; error?: { message?: string } };
  if (payload.error) {
    throw new Error(`Celo RPC error: ${payload.error.message ?? 'unknown'}`);
  }
  if (payload.result === undefined) {
    throw new Error('Celo RPC empty result');
  }
  return payload.result;
}

export async function getCeloBlockNumber(rpcUrl: string = CELO_RPC_URL, fetchFn: typeof fetch = fetch): Promise<number> {
  const hex = await celoRpcCall<string>('eth_blockNumber', [], rpcUrl, fetchFn);
  return Number(parseHexUint(hex));
}

export async function readErc20Or721Balance(
  contractAddress: `0x${string}`,
  owner: `0x${string}`,
  rpcUrl: string = CELO_RPC_URL,
  fetchFn: typeof fetch = fetch,
): Promise<bigint> {
  const data = `${SELECTOR_BALANCE_OF}${encodeAddressArg(owner)}`;
  const res = await celoRpcCall<string>(
    'eth_call',
    [{ to: contractAddress, data }, 'latest'],
    rpcUrl,
    fetchFn,
  );
  return parseHexUint(res);
}

export async function inspectCoreContracts(
  rpcUrl: string = CELO_RPC_URL,
  fetchFn: typeof fetch = fetch,
): Promise<ContractStatus[]> {
  const entries: Array<[string, `0x${string}`]> = [
    ['ERC-8004 Identity Registry', CONTRACTS.erc8004Identity],
    ['Self Agent ID Registry', CONTRACTS.selfAgentRegistry],
    ['Textile FX LimitOrderReactor', CONTRACTS.limitOrderReactor],
    ['Permit2 Router', CONTRACTS.permit2],
  ];
  const results = await Promise.all(
    entries.map(async ([name, address]) => {
      const code = await celoRpcCall<string>('eth_getCode', [address, 'latest'], rpcUrl, fetchFn);
      const codeBytes = code && code.length > 2 ? (code.length - 2) / 2 : 0;
      return { name, address, deployed: codeBytes > 0, codeBytes };
    }),
  );
  return results;
}

export function deriveTierPolicy(selfBalance: number, erc8004Balance: number): Pick<
  AgentTrustProfile,
  'tier' | 'spreadBps' | 'quoteFeeUsdtRaw' | 'quoteFeeUsd' | 'rateLimitPerMin' | 'institutionalAllowed'
> {
  if (selfBalance > 0) {
    return {
      tier: 'self_verified',
      spreadBps: 8,
      quoteFeeUsdtRaw: '10000', // $0.01 USDT (6 dec)
      quoteFeeUsd: '0.01',
      rateLimitPerMin: 60,
      institutionalAllowed: true,
    };
  }
  if (erc8004Balance > 0) {
    return {
      tier: 'erc8004_registered',
      spreadBps: 22,
      quoteFeeUsdtRaw: '20000', // $0.02 USDT (6 dec)
      quoteFeeUsd: '0.02',
      rateLimitPerMin: 20,
      institutionalAllowed: false,
    };
  }
  return {
    tier: 'unverified',
    spreadBps: 45,
    quoteFeeUsdtRaw: '50000', // $0.05 USDT surcharge
    quoteFeeUsd: '0.05',
    rateLimitPerMin: 5,
    institutionalAllowed: false,
  };
}

export async function getAgentTrustProfile(
  address: `0x${string}`,
  rpcUrl: string = CELO_RPC_URL,
  fetchFn: typeof fetch = fetch,
): Promise<AgentTrustProfile> {
  if (!isEvmAddress(address)) {
    throw new Error('Invalid EVM address');
  }
  const [blockHex, selfBal, erc8004Bal, usdtBal, usdcBal, celoWeiHex] = await Promise.all([
    celoRpcCall<string>('eth_blockNumber', [], rpcUrl, fetchFn),
    readErc20Or721Balance(CONTRACTS.selfAgentRegistry, address, rpcUrl, fetchFn),
    readErc20Or721Balance(CONTRACTS.erc8004Identity, address, rpcUrl, fetchFn),
    readErc20Or721Balance(SETTLEMENT_ASSETS.USDT.address, address, rpcUrl, fetchFn),
    readErc20Or721Balance(SETTLEMENT_ASSETS.USDC.address, address, rpcUrl, fetchFn),
    celoRpcCall<string>('eth_getBalance', [address, 'latest'], rpcUrl, fetchFn),
  ]);

  const selfAgentBalance = Number(selfBal);
  const erc8004Balance = Number(erc8004Bal);
  const policy = deriveTierPolicy(selfAgentBalance, erc8004Balance);

  return {
    address,
    selfAgentBalance,
    erc8004Balance,
    usdtBalanceRaw: usdtBal.toString(),
    usdcBalanceRaw: usdcBal.toString(),
    celoBalanceWei: parseHexUint(celoWeiHex).toString(),
    checkedAtBlock: Number(parseHexUint(blockHex)),
    ...policy,
  };
}

interface RawReceiptLog {
  address?: string;
  topics?: string[];
  data?: string;
}

interface RawReceipt {
  status?: string;
  blockNumber?: string;
  from?: string;
  logs?: RawReceiptLog[];
}

interface RawTx {
  from?: string;
  input?: string;
}

/**
 * Fail-closed verification of a real Celo Mainnet ERC-20 payment transaction receipt.
 */
export async function verifyOnChainPaymentReceipt(
  txHash: `0x${string}`,
  expectedTokenAddress: `0x${string}`,
  expectedPayTo: `0x${string}`,
  minAmountRaw: bigint,
  rpcUrl: string = CELO_RPC_URL,
  fetchFn: typeof fetch = fetch,
): Promise<VerifiedPaymentReceipt> {
  if (!isTxHash(txHash)) {
    return {
      valid: false,
      txHash,
      blockNumber: null,
      from: null,
      toToken: expectedTokenAddress,
      recipient: expectedPayTo,
      amountRaw: '0',
      erc8021Codes: [],
      reason: 'Invalid transaction hash format',
    };
  }

  const [receipt, tx] = await Promise.all([
    celoRpcCall<RawReceipt | null>('eth_getTransactionReceipt', [txHash], rpcUrl, fetchFn),
    celoRpcCall<RawTx | null>('eth_getTransactionByHash', [txHash], rpcUrl, fetchFn),
  ]);

  if (!receipt) {
    return {
      valid: false,
      txHash,
      blockNumber: null,
      from: null,
      toToken: expectedTokenAddress,
      recipient: expectedPayTo,
      amountRaw: '0',
      erc8021Codes: [],
      reason: 'Transaction receipt not found or still pending on Celo Mainnet',
    };
  }

  if (receipt.status !== '0x1') {
    return {
      valid: false,
      txHash,
      blockNumber: receipt.blockNumber ? Number(parseHexUint(receipt.blockNumber)) : null,
      from: receipt.from ?? null,
      toToken: expectedTokenAddress,
      recipient: expectedPayTo,
      amountRaw: '0',
      erc8021Codes: [],
      reason: 'Transaction reverted on-chain',
    };
  }

  const targetToken = expectedTokenAddress.toLowerCase();
  const targetPayToPadded = `0x${expectedPayTo.slice(2).toLowerCase().padStart(64, '0')}`;

  let matchedAmount = 0n;
  for (const log of receipt.logs ?? []) {
    if (
      log.address?.toLowerCase() === targetToken &&
      log.topics?.[0]?.toLowerCase() === ERC20_TRANSFER_TOPIC &&
      log.topics?.[2]?.toLowerCase() === targetPayToPadded
    ) {
      matchedAmount += parseHexUint(log.data);
    }
  }

  const decodedSuffix = tx?.input ? decodeErc8021Suffix(tx.input) : { present: false, codes: [] };

  if (matchedAmount < minAmountRaw) {
    return {
      valid: false,
      txHash,
      blockNumber: receipt.blockNumber ? Number(parseHexUint(receipt.blockNumber)) : null,
      from: receipt.from ?? null,
      toToken: expectedTokenAddress,
      recipient: expectedPayTo,
      amountRaw: matchedAmount.toString(),
      erc8021Codes: decodedSuffix.codes,
      reason: `Insufficient ERC-20 transfer to PayTo: got ${matchedAmount.toString()}, need >= ${minAmountRaw.toString()}`,
    };
  }

  return {
    valid: true,
    txHash,
    blockNumber: receipt.blockNumber ? Number(parseHexUint(receipt.blockNumber)) : null,
    from: receipt.from ?? tx?.from ?? null,
    toToken: expectedTokenAddress,
    recipient: expectedPayTo,
    amountRaw: matchedAmount.toString(),
    erc8021Codes: decodedSuffix.codes,
  };
}
