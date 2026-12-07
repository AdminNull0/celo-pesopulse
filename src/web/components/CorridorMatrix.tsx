import type { CorridorRow } from '../../core/fxEngine';
import type { CorridorSymbol } from '../../core/constants';

interface CorridorMatrixProps {
  corridors: CorridorRow[];
  selectedCorridor: CorridorSymbol;
  onSelectCorridor: (symbol: CorridorSymbol) => void;
  updatedAtUtc: string | null;
}

function shortAddr(addr: string): string {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function CorridorMatrix({
  corridors,
  selectedCorridor,
  onSelectCorridor,
  updatedAtUtc,
}: CorridorMatrixProps) {
  return (
    <section className="panel" aria-labelledby="corridor-matrix-heading">
      <div className="panel-head">
        <div>
          <h2 id="corridor-matrix-heading" className="panel-title">
            Textile FX Stablecoin Corridors (Celo Mainnet)
          </h2>
          <p className="panel-sub">
            Live USD FX reference paired with on-chain Textile FX LimitOrderReactor &amp; Permit2 routes
          </p>
        </div>
        <span className="mono panel-sub">{updatedAtUtc ? `FX: ${updatedAtUtc}` : 'Loading live rates…'}</span>
      </div>

      <div className="table-wrap">
        <table className="ledger-table">
          <thead>
            <tr>
              <th>Corridor</th>
              <th>Market</th>
              <th className="num-col">Mid / USD</th>
              <th className="num-col">Self Tier (8 bps)</th>
              <th className="num-col">Unverified (45 bps)</th>
              <th>Method</th>
              <th>Contract</th>
            </tr>
          </thead>
          <tbody>
            {corridors.map((row) => {
              const isSelected = row.toSymbol === selectedCorridor;
              return (
                <tr key={row.corridorId} className={isSelected ? 'selected-row' : undefined}>
                  <td>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onSelectCorridor(row.toSymbol)}
                      aria-pressed={isSelected}
                    >
                      <span className="mono">{row.corridorId}</span>
                    </button>
                  </td>
                  <td>{row.region}</td>
                  <td className="mono num num-col">{row.midRatePerUsd.toFixed(4)}</td>
                  <td className="mono num num-col">{row.effectiveRateSelf.toFixed(4)}</td>
                  <td className="mono num num-col">{row.effectiveRateUnverified.toFixed(4)}</td>
                  <td>
                    <span className="pill mono">{row.settlementMethod}</span>
                  </td>
                  <td className="mono">
                    <a
                      className="link-ext"
                      href={`https://celoscan.io/token/${row.tokenAddress}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {shortAddr(row.tokenAddress)}
                    </a>
                  </td>
                </tr>
              );
            })}
            {corridors.length === 0 ? (
              <tr>
                <td colSpan={7} className="panel-sub">
                  Fetching verified corridor contracts and live FX feeds…
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}
