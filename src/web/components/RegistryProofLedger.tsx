import type { ContractStatus } from '../../core/celoRpc';

export interface MainnetProofItem {
  label: string;
  txHash: string;
  standard: string;
  blockNumber?: number;
  detail: string;
}

export interface MainnetProofBundle {
  network: string;
  chainId: number;
  status: string;
  deployerAddress: string;
  erc8004AgentId: string | null;
  erc8004TxHash: string | null;
  proofs: MainnetProofItem[];
}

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
  return (
    <div className="desk-grid">
      <section className="panel" aria-labelledby="contracts-heading">
        <div className="panel-head">
          <div>
            <h2 id="contracts-heading" className="panel-title">
              Celo Mainnet Contract Verification
            </h2>
            <p className="panel-sub">Live eth_getCode bytecounts read from forno.celo.org</p>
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
                      {c.address.slice(0, 8)}…{c.address.slice(-6)}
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

        <div className="panel-head" style={{ marginBlockStart: '18px' }}>
          <div>
            <h3 className="panel-title">Mainnet Transaction Proofs</h3>
            <p className="panel-sub">
              Wallet: <span className="mono">{proofsBundle?.deployerAddress ?? '0x8EB881BD803c3A629b1835a348D1C8F3E8f1BA4F'}</span>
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
          <div className="note-box">
            <strong>No fabricated mainnet hashes.</strong> Once the deployer wallet receives CELO gas + USD₮, run{' '}
            <span className="mono">npm run mainnet:register</span> and <span className="mono">npm run mainnet:demo</span>{' '}
            to populate live Celoscan transaction proofs and the ERC-8004 agent ID.
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="agent-card-heading">
        <div className="panel-head">
          <div>
            <h2 id="agent-card-heading" className="panel-title">
              ERC-8004 / A2A Discovery Card
            </h2>
            <p className="panel-sub">Served live at /.well-known/agent-card.json</p>
          </div>
        </div>
        <pre className="code-block">
          {agentCardJson ? JSON.stringify(agentCardJson, null, 2) : 'Loading agent card…'}
        </pre>
      </section>
    </div>
  );
}
