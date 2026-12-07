/**
 * Register PesoPulse in the canonical Celo Mainnet ERC-8004 Identity Registry
 * (0x8004A169FB4a3325136EB29fA0ceB6D2e539a432) with an ERC-8021 Schema 0 calldata suffix.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  encodeFunctionData,
  http,
  parseAbi,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { celo } from 'viem/chains';

const ERC8004_REGISTRY = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432';
const AGENT_CARD_URI = 'https://pesopulse.admin-null0.workers.dev/.well-known/agent-card.json';
const PROOFS_PATH = path.resolve(import.meta.dirname, '..', 'src', 'data', 'mainnet_proofs.json');

const ERC8004_ABI = parseAbi([
  'function register(string agentURI) returns (uint256 agentId)',
  'event Registered(uint256 indexed agentId, string agentURI, address indexed owner)',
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
  const key = execFileSync('python', ['-c', py, dbPath], { encoding: 'utf8' }).trim();
  if (!key || key.length !== 66) {
    throw new Error('No valid 32-byte CELO_PRIVATE_KEY found in env or data/vault.db');
  }
  return key;
}

async function main() {
  const pk = loadPrivateKey();
  const account = privateKeyToAccount(pk);
  const rpcUrl = process.env.CELO_RPC_URL || 'https://forno.celo.org';

  const publicClient = createPublicClient({ chain: celo, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain: celo, transport: http(rpcUrl) });

  const balanceWei = await publicClient.getBalance({ address: account.address });
  const balanceCelo = Number(balanceWei) / 1e18;
  console.log(`Deployer: ${account.address} | Balance: ${balanceCelo.toFixed(6)} CELO`);

  if (balanceCelo < 0.05) {
    console.error('ABORT: Insufficient CELO for mainnet registration (need >= 0.05 CELO).');
    process.exit(2);
  }

  const baseData = encodeFunctionData({
    abi: ERC8004_ABI,
    functionName: 'register',
    args: [AGENT_CARD_URI],
  });
  const taggedData = `${baseData}${encodeErc8021Suffix()}`;

  const txHash = await walletClient.sendTransaction({
    to: ERC8004_REGISTRY,
    data: taggedData,
  });
  console.log(`Broadcasted ERC-8004 register() tx: ${txHash}`);
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });

  let agentId = null;
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() === ERC8004_REGISTRY.toLowerCase()) {
      try {
        const decoded = decodeEventLog({ abi: ERC8004_ABI, data: log.data, topics: log.topics });
        if (decoded.eventName === 'Registered') {
          agentId = decoded.args.agentId.toString();
          break;
        }
      } catch {
        // ignore non-Registered logs (e.g. ERC-721 Transfer)
      }
    }
  }

  const proofs = JSON.parse(fs.readFileSync(PROOFS_PATH, 'utf8'));
  proofs.status = 'mainnet_registered';
  proofs.erc8004AgentId = agentId;
  proofs.erc8004TxHash = txHash;
  proofs.proofs = [
    {
      label: `ERC-8004 Agent Registration (agentId=${agentId ?? 'pending'})`,
      txHash,
      standard: 'ERC-8004 + ERC-8021',
      blockNumber: Number(receipt.blockNumber),
      detail: AGENT_CARD_URI,
    },
    ...(proofs.proofs || []).filter((p) => p.txHash !== txHash),
  ];
  fs.writeFileSync(PROOFS_PATH, `${JSON.stringify(proofs, null, 2)}\n`);
  console.log(`Saved ERC-8004 agentId=${agentId} to mainnet_proofs.json`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
