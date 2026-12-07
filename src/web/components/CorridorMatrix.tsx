import { useState } from 'react';
import { ArrowUpRight, ExternalLink } from 'lucide-react';
import type { CorridorRow } from '../../core/fxEngine';
import type { CorridorSymbol } from '../../core/constants';

interface CorridorMatrixProps {
  corridors: CorridorRow[];
  selectedCorridor: CorridorSymbol;
  onSelectCorridor: (symbol: CorridorSymbol) => void;
  onOpenDeskQuote: (symbol: CorridorSymbol) => void;
  updatedAtUtc: string | null;
}

const NOTIONAL_PRESETS = [100, 500, 1000, 10000] as const;

export function CorridorMatrix({
  corridors,
  selectedCorridor,
  onSelectCorridor,
  onOpenDeskQuote,
  updatedAtUtc,
}: CorridorMatrixProps) {
  const [notionalUsd, setNotionalUsd] = useState<number>(1000);

  return (
    <section className="panel" aria-labelledby="corridor-matrix-heading">
      <div className="panel-head">
        <div>
          <div className="panel-kicker">TEXTILE FX STABLECOIN CORRIDORS</div>
          <h2 id="corridor-matrix-heading" className="panel-title">
            Celo Mainnet Regional Liquidity Matrix
          </h2>
          <p className="panel-sub">
            Live USD FX telemetry mapped to Textile FX LimitOrderReactor &amp; Permit2 tokens ·{' '}
            <span className="mono">{updatedAtUtc ?? 'loading…'}</span>
          </p>
        </div>

        <div className="preset-row" aria-label="Notional preview selector">
          {NOTIONAL_PRESETS.map((amt) => (
            <button
              key={amt}
              type="button"
              className={`btn btn-sm mono ${notionalUsd === amt ? 'btn-primary' : ''}`}
              onClick={() => setNotionalUsd(amt)}
            >
              ${amt.toLocaleString()}
            </button>
          ))}
        </div>
      </div>

      <div className="table-wrap">
        <table className="ledger-table">
          <thead>
            <tr>
              <th>Corridor</th>
              <th>Market</th>
              <th className="num-col">Mid / USD</th>
              <th className="num-col">Self Payout (8 bps)</th>
              <th className="num-col">Unverified (45 bps)</th>
              <th className="num-col">Self Savings</th>
              <th>Method</th>
              <th>Contract</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {corridors.map((row) => {
              const isSelected = row.toSymbol === selectedCorridor;
              const payoutSelf = notionalUsd * row.effectiveRateSelf;
              const payoutBot = notionalUsd * row.effectiveRateUnverified;
              const savingsUsd = (notionalUsd * (row.unverifiedSpreadBps - row.selfVerifiedSpreadBps)) / 10_000;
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
                  <td className="mono num num-col" style={{ color: 'var(--status-verified-fg)', fontWeight: 600 }}>
                    {payoutSelf.toLocaleString(undefined, { maximumFractionDigits: 2 })} {row.fiatCode}
                  </td>
                  <td className="mono num num-col" style={{ color: 'var(--text-muted)' }}>
                    {payoutBot.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </td>
                  <td className="mono num num-col" style={{ color: 'var(--accent-primary)' }}>
                    +${savingsUsd.toFixed(2)}
                  </td>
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
                      {row.tokenAddress.slice(0, 6)}…{row.tokenAddress.slice(-4)}{' '}
                      <ExternalLink size={11} style={{ verticalAlign: 'middle' }} aria-hidden="true" />
                    </a>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-sm btn-jade"
                      onClick={() => onOpenDeskQuote(row.toSymbol)}
                    >
                      <span>Quote</span>
                      <ArrowUpRight size={13} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              );
            })}
            {corridors.length === 0 ? (
              <tr>
                <td colSpan={9} className="panel-sub">
                  Fetching verified Celo Mainnet corridor contracts and live FX feeds…
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}
