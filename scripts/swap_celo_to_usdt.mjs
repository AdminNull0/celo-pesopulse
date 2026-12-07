/**
 * Swap 20 native/ERC-20 CELO -> USD₮ on Celo Mainnet via Uniswap V3 SwapRouter02
 * (0x5615CDAb10dc425a742d643d949a7F474C01abc4, pool fee=100), appending ERC-8021 Schema 0 tags.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  http,
  parseAbi,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { celo } from 'viem/chains';

const CELO_ERC20 = '0x471EcE3750Da237f93B8E339c536989b8978a438';
const USDT_CELO = '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e';
const SWAP_ROUTER_02 = '0x5615CDAb10dc425a742d643d949a7F474C01abc4';
const PROOFS_PATH = path.resolve(import.meta.dirname, '..', 'src', 'data', 'mainnet_proofs.json');

const ERC20_ABI = parseAbi([
  'function approve(address spender, uint256 value) returns (bool)',
  'function balanceOf(address owner) view returns (uint256)',
]);

const SWAP_ROUTER_02_ABI = parseAbi([
  'function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96) params) payable returns (uint256 amountOut)',
]);

function encodeErc8021Suffix(codes = ['pesopulse', 'celo_aofb']) {
  const bytes = new TextEncoder().encode(codes.join(','));
  const lenHex = bytes.length.toString(16).padStart(2, '0');
  const payloadHex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${lenHex}${payloadHex}0080218021802180218021802180218021`;
}

function loadPrivateKey() {
  if (process.env.CELO_PRIVATE_KEY?.trim()) {
    const k = process.env.CELO_PRIVATE_KEY.trim();
    return k.startsWith('0x') ? k : `0x${k}`;
  }
  const dbPath = path.resolve(import.meta.dirname, '..', '..', '..', '..', 'data', 'vault.db');
  const py = [
    'import sqlite3, sys',
    'con = sqlite3.connect(sys.argv[1])',
    "rows = dict(con.execute(\"SELECT provider, api_key FROM api_keys WHERE provider IN ('celo_deployer','delphi_wallet')\").fetchall())",
    "k = (rows.get('celo_deployer') or rows.get('delphi_wallet') or '').strip()",
    "sys.stdout.write(k if k.startswith('0x') else ('0x'+k if k else ''))",
  ].join('\n');
  return execFileSync('python', ['-c', py, dbPath], { encoding: 'utf8' }).trim();
}

async function main() {
  const pk = loadPrivateKey();
  const account = privateKeyToAccount(pk);
  const publicClient = createPublicClient({ chain: celo, transport: http('https://forno.celo.org') });
  const walletClient = createWalletClient({ account, chain: celo, transport: http('https://forno.celo.org') });

  const amountIn = 20_000_000_000_000_000_000n; // 20 CELO (~$1.00 USD)
  const balWei = await publicClient.getBalance({ address: account.address });
  console.log(`Wallet: ${account.address} | Balance: ${(Number(balWei) / 1e18).toFixed(6)} CELO`);
  if (balWei < amountIn + 500_000_000_000_000_000n) {
    throw new Error('Insufficient CELO for swap + gas');
  }

  // 1. Approve SwapRouter02 to pull 20 CELO ERC-20
  const approveData = encodeFunctionData({
    abi: ERC20_ABI,
    functionName: 'approve',
    args: [SWAP_ROUTER_02, amountIn],
  });
  const approveTx = await walletClient.sendTransaction({
    to: CELO_ERC20,
    data: `${approveData}${encodeErc8021Suffix()}`,
  });
  console.log(`Approve tx: ${approveTx}`);
  const approveReceipt = await publicClient.waitForTransactionReceipt({ hash: approveTx });
  if (approveReceipt.status !== 'success') throw new Error('Approve reverted');

  // 2. Execute exactInputSingle (CELO -> USDT, 0.01% pool fee=100, min $0.50 USDT out)
  const swapData = encodeFunctionData({
    abi: SWAP_ROUTER_02_ABI,
    functionName: 'exactInputSingle',
    args: [
      {
        tokenIn: CELO_ERC20,
        tokenOut: USDT_CELO,
        fee: 100,
        recipient: account.address,
        amountIn,
        amountOutMinimum: 500_000n,
        sqrtPriceLimitX96: 0n,
      },
    ],
  });
  const swapTx = await walletClient.sendTransaction({
    to: SWAP_ROUTER_02,
    data: `${swapData}${encodeErc8021Suffix()}`,
  });
  console.log(`Swap tx: ${swapTx}`);
  const swapReceipt = await publicClient.waitForTransactionReceipt({ hash: swapTx });
  if (swapReceipt.status !== 'success') throw new Error('Swap reverted');

  const usdtBal = await publicClient.readContract({
    address: USDT_CELO,
    abi: ERC20_ABI,
    functionName: 'balanceOf',
    args: [account.address],
  });
  const celoAfter = await publicClient.getBalance({ address: account.address });
  console.log(
    `SWAP COMPLETE | USDT=${(Number(usdtBal) / 1e6).toFixed(6)} | CELO=${(Number(celoAfter) / 1e18).toFixed(6)}`,
  );

  const proofs = JSON.parse(fs.readFileSync(PROOFS_PATH, 'utf8'));
  proofs.proofs = [
    {
      label: `Uniswap V3 Swap (20 CELO -> ${(Number(usdtBal) / 1e6).toFixed(4)} USD₮)`,
      txHash: swapTx,
      standard: 'Uniswap V3 + ERC-8021',
      blockNumber: Number(swapReceipt.blockNumber),
      detail: `Pool 0x6cde5f5a... (0.01% fee)`,
    },
    ...(proofs.proofs || []).filter((p) => p.txHash !== swapTx),
  ];
  fs.writeFileSync(PROOFS_PATH, `${JSON.stringify(proofs, null, 2)}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
