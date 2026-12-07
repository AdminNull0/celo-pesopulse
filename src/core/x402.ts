import {
  CELO_CAIP2,
  SETTLEMENT_ASSETS,
  X402_FACILITATOR_URL,
  type SettlementSymbol,
} from './constants';
import {
  type AgentTrustProfile,
  type VerifiedPaymentReceipt,
  isTxHash,
  verifyOnChainPaymentReceipt,
} from './celoRpc';

export interface X402PaymentAccept {
  scheme: 'exact';
  network: typeof CELO_CAIP2;
  amount: string;
  asset: `0x${string}`;
  payTo: `0x${string}`;
  maxTimeoutSeconds: number;
  extra: {
    name: string;
    version: string;
    assetTransferMethod: 'eip3009';
    agentTier: AgentTrustProfile['tier'];
    spreadBps: number;
    erc8021Codes: readonly string[];
  };
}

export interface X402PaymentRequiredPayload {
  x402Version: 2;
  resource: {
    url: string;
    description: string;
    mimeType: 'application/json';
  };
  accepts: X402PaymentAccept[];
  trustProfile: AgentTrustProfile;
  error: string;
}

export interface X402VerificationResult {
  paid: boolean;
  mode: 'facilitator' | 'celo_tx' | null;
  receipt?: VerifiedPaymentReceipt;
  payer?: string | null;
  reason?: string;
}

export function buildX402Requirements(
  resourceUrl: string,
  description: string,
  payTo: `0x${string}`,
  trustProfile: AgentTrustProfile,
  settlementSymbol: SettlementSymbol = 'USDT',
): X402PaymentRequiredPayload {
  const assetSpec = SETTLEMENT_ASSETS[settlementSymbol];
  return {
    x402Version: 2,
    resource: {
      url: resourceUrl,
      description,
      mimeType: 'application/json',
    },
    accepts: [
      {
        scheme: 'exact',
        network: CELO_CAIP2,
        amount: trustProfile.quoteFeeUsdtRaw,
        asset: assetSpec.address,
        payTo,
        maxTimeoutSeconds: 300,
        extra: {
          name: assetSpec.eip712Name,
          version: assetSpec.eip712Version,
          assetTransferMethod: 'eip3009',
          agentTier: trustProfile.tier,
          spreadBps: trustProfile.spreadBps,
          erc8021Codes: ['pesopulse', 'celo_aofb'],
        },
      },
    ],
    trustProfile,
    error: `HTTP 402 Payment Required — $${trustProfile.quoteFeeUsd} ${assetSpec.symbol} (${trustProfile.tier})`,
  };
}

export function encodePaymentRequiredHeader(payload: X402PaymentRequiredPayload): string {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let bin = '';
  for (const b of bytes) {
    bin += String.fromCharCode(b);
  }
  return btoa(bin);
}

function decodeHeaderPayload(rawHeader: string): unknown {
  const trimmed = rawHeader.trim();
  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed);
  }
  const bin = atob(trimmed);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

export async function verifyX402PaymentHeader(
  rawHeader: string,
  requirements: X402PaymentRequiredPayload,
  usedTxHashes: Set<string>,
  options: {
    rpcUrl?: string;
    facilitatorUrl?: string;
    fetchFn?: typeof fetch;
  } = {},
): Promise<X402VerificationResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const facilitatorUrl = options.facilitatorUrl ?? X402_FACILITATOR_URL;

  let parsed: Record<string, unknown>;
  try {
    const decoded = decodeHeaderPayload(rawHeader);
    if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) {
      return { paid: false, mode: null, reason: 'Malformed X-PAYMENT / PAYMENT-SIGNATURE header' };
    }
    parsed = decoded as Record<string, unknown>;
  } catch {
    return { paid: false, mode: null, reason: 'Invalid JSON or base64 in payment header' };
  }

  const accept = requirements.accepts[0];
  if (!accept) {
    return { paid: false, mode: null, reason: 'No accepted payment requirement configured' };
  }

  // Mode B: Direct on-chain Celo Mainnet ERC-20 transfer proof
  if (parsed.type === 'celo_tx' && typeof parsed.txHash === 'string') {
    const txHashLower = parsed.txHash.toLowerCase();
    if (!isTxHash(parsed.txHash)) {
      return { paid: false, mode: 'celo_tx', reason: 'Invalid txHash format' };
    }
    if (usedTxHashes.has(txHashLower)) {
      return { paid: false, mode: 'celo_tx', reason: 'Payment transaction hash already consumed (replay blocked)' };
    }

    const receipt = await verifyOnChainPaymentReceipt(
      parsed.txHash,
      accept.asset,
      accept.payTo,
      BigInt(accept.amount),
      options.rpcUrl,
      fetchFn,
    );
    if (!receipt.valid) {
      return {
        paid: false,
        mode: 'celo_tx',
        receipt,
        reason: receipt.reason ?? 'On-chain payment receipt failed verification',
      };
    }

    usedTxHashes.add(txHashLower);
    return {
      paid: true,
      mode: 'celo_tx',
      receipt,
      payer: receipt.from,
    };
  }

  // Mode A: Standard x402 v2 EIP-3009 payload verified against api.x402.celo.org/verify
  try {
    const verifyRes = await fetchFn(`${facilitatorUrl}/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'pesopulse-worker/1.0',
      },
      body: JSON.stringify({
        x402Version: 2,
        paymentPayload: parsed,
        paymentRequirements: accept,
      }),
    });

    if (!verifyRes.ok) {
      return {
        paid: false,
        mode: 'facilitator',
        reason: `Celo x402 facilitator returned HTTP ${verifyRes.status}`,
      };
    }

    const body = (await verifyRes.json()) as { isValid?: boolean; invalidReason?: string; payer?: string };
    if (body.isValid !== true) {
      return {
        paid: false,
        mode: 'facilitator',
        reason: body.invalidReason ?? 'x402 signature verification failed',
      };
    }
    return {
      paid: true,
      mode: 'facilitator',
      payer: body.payer ?? null,
    };
  } catch (err) {
    return {
      paid: false,
      mode: 'facilitator',
      reason: `Facilitator verification unreachable: ${err instanceof Error ? err.message : 'network error'}`,
    };
  }
}
