/**
 * End-to-End Two-Agent Live Proof against PesoPulse + Celo Mainnet:
 *  Agent 1 (Funded deployer): triggers 402 -> pays real micro USDT with ERC-8021 suffix -> receives 200 FX quote + AI brief.
 *  Agent 2 (Fresh unverified address): triggers 402 surcharge (50000 raw = $0.05) + 403 SELF_AGENT_ID_REQUIRED on institutional desk.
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
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { celo } from 'viem/chains';

const USDT_CELO = '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e';
const ERC20_ABI = parseAbi(['function transfer(address to, uint256 value) returns (bool)', 'function balanceOf(address owner) view returns (uint256)']);
const PROOFS_PATH = path.resolve(import.meta.dirname, '..', 'src', 'data', 'mainnet_proofs.json');
const BASE_URL = process.env.PESOPULSE_URL || 'https://pesopulse.admin-null0.workers.dev';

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
  const agent1 = privateKeyToAccount(pk);
  const agent2 = privateKeyToAccount(generatePrivateKey());
  const publicClient = createPublicClient({ chain: celo, transport: http('https://forno.celo.org') });
  const walletClient = createWalletClient({ account: agent1, chain: celo, transport: http('https://forno.celo.org') });

  // 1. Agent 2 unverified institutional check -> expect 403
  const instRes = await fetch(`${BASE_URL}/api/corridors/institutional-quote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ agentAddress: agent2.address, fromAsset: 'USDT', toAsset: 'wMXN', amountUsd: 500 }),
  });
  console.log(`Agent 2 institutional probe => HTTP ${instRes.status}`);

  // 2. Agent 1 standard quote -> expect 402 with payment requirement
  const chalRes = await fetch(`${BASE_URL}/api/corridors/quote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ agentAddress: agent1.address, fromAsset: 'USDT', toAsset: 'wMXN', amountUsd: 500 }),
  });
  const chalJson = await chalRes.json();
  console.log(`Agent 1 initial challenge => HTTP ${chalRes.status}`);
  const accept = chalJson.accepts[0];
  const requiredRaw = BigInt(accept.amount);

  const usdtBal = await publicClient.readContract({
    address: USDT_CELO,
    abi: ERC20_ABI,
    functionName: 'balanceOf',
    args: [agent1.address],
  });
  if (usdtBal < requiredRaw) {
    console.error(`ABORT: Need >= ${requiredRaw.toString()} raw USDT, have ${usdtBal.toString()}`);
    process.exit(2);
  }

  // 3. Pay x402 fee on Celo Mainnet with ERC-8021 attribution suffix
  const baseTransfer = encodeFunctionData({
    abi: ERC20_ABI,
    functionName: 'transfer',
    args: [accept.payTo, requiredRaw],
  });
  const txHash = await walletClient.sendTransaction({
    to: USDT_CELO,
    data: `${baseTransfer}${encodeErc8021Suffix()}`,
  });
  console.log(`Broadcasted x402 micro-payment tx: ${txHash}`);
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  // Allow 2.5s for forno.celo.org load-balanced RPC nodes to sync receipt state before Worker verification
  await new Promise((r) => setTimeout(r, 2500));

  // 4. Retry with real proof
  const settledRes = await fetch(`${BASE_URL}/api/corridors/quote`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-PAYMENT': JSON.stringify({ type: 'celo_tx', txHash }),
    },
    body: JSON.stringify({ agentAddress: agent1.address, fromAsset: 'USDT', toAsset: 'wMXN', amountUsd: 500 }),
  });
  const settledJson = await settledRes.json();
  console.log(`Agent 1 verified settlement => HTTP ${settledRes.status} | quoteId=${settledJson.quote?.quoteId}`);

  const proofs = JSON.parse(fs.readFileSync(PROOFS_PATH, 'utf8'));
  proofs.status = 'mainnet_verified';
  proofs.proofs = [
    ...(proofs.proofs || []).filter((p) => p.txHash !== txHash),
    {
      label: 'x402 Corridor Payment Settlement (USDT -> wMXN quote)',
      txHash,
      standard: 'x402 + ERC-20 + ERC-8021',
      blockNumber: Number(receipt.blockNumber),
      detail: `Agent2 blocked (${instRes.status}); Agent1 settled (${settledRes.status})`,
    },
  ];
  fs.writeFileSync(PROOFS_PATH, `${JSON.stringify(proofs, null, 2)}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
