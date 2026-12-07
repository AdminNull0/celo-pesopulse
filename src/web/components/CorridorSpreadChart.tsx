import type { CorridorRow } from '../../core/fxEngine';
import type { CorridorSymbol } from '../../core/constants';

interface CorridorSpreadChartProps {
  corridors: CorridorRow[];
  selectedCorridor: CorridorSymbol;
  onSelectCorridor: (symbol: CorridorSymbol) => void;
  updatedAtUtc: string | null;
}

export function CorridorSpreadChart({
  corridors,
  selectedCorridor,
  onSelectCorridor,
  updatedAtUtc,
}: CorridorSpreadChartProps) {
  const notionalUsd = 10_000;
  // Real savings per $10k notional between Self Verified (8 bps) vs Unverified (45 bps) = $37.00,
  // paired with live USD reference FX rates for visual corridor inspection.
  const rows = corridors.slice(0, 5);
  const maxRateLog = rows.length
    ? Math.max(...rows.map((r) => Math.log10(Math.max(1.5, r.midRatePerUsd))))
    : 4;

  return (
    <section className="panel" aria-labelledby="telemetry-chart-heading">
      <div className="panel-head">
        <div>
          <div className="panel-kicker">LIVE CORRIDOR SPREAD TELEMETRY</div>
          <h2 id="telemetry-chart-heading" className="panel-title">
            USD₮ Execution Tier Comparison across LatAm &amp; EM Corridors
          </h2>
          <p className="panel-sub">
            Click any corridor rail to focus quote pricing · Saving $37.00 per $10,000 notional via Self Agent ID (8 vs 45 bps)
          </p>
        </div>
        <span className="pill mono">{updatedAtUtc ?? 'Live feed'}</span>
      </div>

      <svg
        viewBox="0 0 760 220"
        width="100%"
        role="img"
        aria-label="Corridor spread and live mid-rate chart"
        style={{ display: 'block', backgroundColor: 'var(--surface-rail)', borderRadius: '6px', border: '1px solid var(--border-subtle)' }}
      >
        {/* Subtle reference lines */}
        <line x1="110" y1="30" x2="735" y2="30" stroke="var(--border-subtle)" strokeDasharray="3 3" strokeWidth="1" />
        <line x1="110" y1="110" x2="735" y2="110" stroke="var(--border-subtle)" strokeDasharray="3 3" strokeWidth="1" />
        <line x1="110" y1="185" x2="735" y2="185" stroke="var(--border-subtle)" strokeWidth="1" />

        <text x="16" y="24" fill="var(--text-muted)" fontSize="11" fontFamily="IBM Plex Mono, monospace">
          CORRIDOR
        </text>
        <text x="120" y="24" fill="var(--text-muted)" fontSize="11" fontFamily="IBM Plex Mono, monospace">
          LIVE MID / USD &amp; SELF (8 BPS) vs UNVERIFIED (45 BPS) EFFICIENCY
        </text>

        {rows.map((row, idx) => {
          const y = 44 + idx * 32;
          const selected = row.toSymbol === selectedCorridor;
          const barNorm = Math.log10(Math.max(1.5, row.midRatePerUsd)) / Math.max(1, maxRateLog);
          const selfBarW = Math.round(130 + barNorm * 280);
          const unverifiedBarW = Math.round(selfBarW * (1 - (45 - 8) / 1000));
          const savingsUsd = (notionalUsd * ((45 - 8) / 10_000)).toFixed(2);

          return (
            <g
              key={row.corridorId}
              style={{ cursor: 'pointer' }}
              onClick={() => onSelectCorridor(row.toSymbol)}
            >
              {selected ? (
                <rect x="8" y={y - 10} width="744" height="26" rx="4" fill="var(--accent-primary-soft)" stroke="var(--accent-primary)" strokeWidth="1" />
              ) : null}
              <text
                x="18"
                y={y + 7}
                fill={selected ? 'var(--text-primary)' : 'var(--text-secondary)'}
                fontSize="12"
                fontWeight="600"
                fontFamily="IBM Plex Mono, monospace"
              >
                {row.toSymbol}
              </text>
              <text x="72" y={y + 7} fill="var(--text-muted)" fontSize="11" fontFamily="Instrument Sans, sans-serif">
                {row.fiatCode}
              </text>

              {/* Self 8 bps bar */}
              <rect x="120" y={y - 5} width={selfBarW} height="9" rx="2" fill="var(--status-verified-fg)" />
              {/* Unverified 45 bps comparison */}
              <rect x="120" y={y + 6} width={unverifiedBarW} height="5" rx="2" fill="var(--accent-primary)" fillOpacity="0.8" />

              <text
                x={132 + selfBarW}
                y={y + 6}
                fill="var(--text-primary)"
                fontSize="11"
                fontFamily="IBM Plex Mono, monospace"
              >
                {row.effectiveRateSelf.toFixed(4)} · saves ${savingsUsd}/10k
              </text>
            </g>
          );
        })}
      </svg>
    </section>
  );
}
