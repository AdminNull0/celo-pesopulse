import { useState } from 'react';
import { Check, Copy, ExternalLink, ShieldCheck } from 'lucide-react';
import type { ContractStatus } from '../../core/celoRpc';
import type { MainnetProofBundle } from '../types';

interface RegistryProofLedgerProps {
  contracts: ContractStatus[];
  proofsBundle: MainnetProofBundle | null;
  agentCardJson: Record<string, unknown> | null;
}

export function RegistryProofLedger({
  contracts,
  proofsBundle,
  agentCardJson,
}: RegistryProofLedgerProps) {
  const [copied, setCopied] = useState(false);

  async function copyAgentCard() {
    if (!agentCardJson) return;
    await navigator.clipboard.writeText(JSON.stringify(agentCardJson, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="two-col">
      <section className="panel" aria-labelledby="contracts-heading">
        <div className="panel-head">
          <div>
            <div className="panel-kicker">
              <ShieldCheck size={13} aria-hidden="true" />
              <span>ON-CHAIN BYTECODE &amp; PROOFS</span>
            </div>
            <h2 id="contracts-heading" className="panel-title">
              Celo Mainnet Contract Verification
            </h2>
            <p className="panel-sub">Live eth_getCode bytecounts read directly from forno.celo.org</p>
          </div>
        </div>

        <div className="table-wrap">
          <table className="ledger-table">
            <thead>
              <tr>
                <th>Protocol Component</th>
                <th>Address</th>
                <th className="num-col">Bytecode</th>
                <th>State</th>
              </tr>
            </thead>
            <tbody>
              {contracts.map((c) => (
                <tr key={c.address}>
                  <td>{c.name}</td>
                  <td className="mono">
                    <a
                      className="link-ext"
                      href={`https://celoscan.io/address/${c.address}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {c.address.slice(0, 8)}…{c.address.slice(-6)}{' '}
                      <ExternalLink size={11} style={{ verticalAlign: 'middle' }} aria-hidden="true" />
                    </a>
                  </td>
                  <td className="mono num num-col">{c.codeBytes} B</td>
                  <td>
                    <span className={`pill ${c.deployed ? 'pill-verified' : 'pill-danger'}`}>
                      {c.deployed ? 'Deployed' : 'Missing'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="panel-head" style={{ marginBlockStart: '20px' }}>
          <div>
            <h3 className="panel-title">Mainnet Transaction Proofs</h3>
            <p className="panel-sub mono">
              Wallet: {proofsBundle?.deployerAddress ?? '0x8EB881BD803c3A629b1835a348D1C8F3E8f1BA4F'}
            </p>
          </div>
          <span className="pill mono">{proofsBundle?.status ?? 'loading'}</span>
        </div>

        {proofsBundle && proofsBundle.proofs.length > 0 ? (
          <div className="table-wrap">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Standard</th>
                  <th>Transaction</th>
                </tr>
              </thead>
              <tbody>
                {proofsBundle.proofs.map((p) => (
                  <tr key={p.txHash}>
                    <td>{p.label}</td>
                    <td className="mono">{p.standard}</td>
                    <td className="mono">
                      <a
                        className="link-ext"
                        href={`https://celoscan.io/tx/${p.txHash}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {p.txHash.slice(0, 10)}…{p.txHash.slice(-6)}
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="callout-box callout-warn">
            <strong>No fabricated mainnet hashes.</strong> Once{' '}
            <span className="mono">0x8EB881BD803c3A629b1835a348D1C8F3E8f1BA4F</span> receives CELO + USD₮, run{' '}
            <span className="mono">npm run mainnet:register</span> and <span className="mono">npm run mainnet:demo</span>{' '}
            to append verified Celoscan hashes and the ERC-8004 Agent ID.
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="agent-card-heading">
        <div className="panel-head">
          <div>
            <div className="panel-kicker">ERC-8004 + A2A METADATA</div>
            <h2 id="agent-card-heading" className="panel-title">
              Agent Discovery Card
            </h2>
            <p className="panel-sub">Served live at /.well-known/agent-card.json</p>
          </div>
          <button type="button" className="btn btn-sm" onClick={copyAgentCard}>
            {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
            <span>{copied ? 'Copied' : 'Copy JSON'}</span>
          </button>
        </div>
        <pre className="code-block">
          {agentCardJson ? JSON.stringify(agentCardJson, null, 2) : 'Loading agent card…'}
        </pre>
      </section>
    </div>
  );
}
