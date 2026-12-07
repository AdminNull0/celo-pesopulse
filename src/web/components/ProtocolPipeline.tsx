import { ArrowRight, Coins, Fingerprint, Scale } from 'lucide-react';
import { CONTRACTS, CORRIDOR_ASSETS, type CorridorSymbol } from '../../core/constants';
import type { AgentTrustProfile } from '../../core/celoRpc';
import type { HealthResponse } from '../types';

interface ProtocolPipelineProps {
  selectedCorridor: CorridorSymbol;
  trustProfile: AgentTrustProfile | null;
  health: HealthResponse | null;
}

export function ProtocolPipeline({
  selectedCorridor,
  trustProfile,
  health,
}: ProtocolPipelineProps) {
  const tierLabel = trustProfile ? trustProfile.tier : 'self_verified (8 bps)';
  const facilitatorMs = health?.x402Facilitator?.upstream?.durationMs;
  const corridor = CORRIDOR_ASSETS[selectedCorridor];

  return (
    <section className="pipeline-strip" aria-label="Three-stage Celo settlement pipeline">
      <div className="pipe-node pipe-node-active">
        <div className="panel-kicker">
          <Fingerprint size={13} aria-hidden="true" />
          <span>1 · IDENTITY LAYER · CELO 42220</span>
        </div>
        <div className="mono" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
          SelfAgentRegistry · {CONTRACTS.selfAgentRegistry.slice(0, 8)}…{CONTRACTS.selfAgentRegistry.slice(-4)}
        </div>
        <div className="kpi-sub">
          Tier: <span className="mono">{tierLabel}</span> + ERC-8004
        </div>
      </div>

      <div className="pipe-arrow" aria-hidden="true">
        <ArrowRight size={18} />
      </div>

      <div className="pipe-node">
        <div className="panel-kicker">
          <Scale size={13} aria-hidden="true" />
          <span>2 · X402 POLICY GATE</span>
        </div>
        <div className="mono" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
          api.x402.celo.org · {health?.x402Facilitator?.status ?? 'ok'}
          {facilitatorMs !== undefined ? ` (${facilitatorMs}ms)` : ''}
        </div>
        <div className="kpi-sub">
          Fail-closed HTTP 402 / 403 + replay guard
        </div>
      </div>

      <div className="pipe-arrow" aria-hidden="true">
        <ArrowRight size={18} />
      </div>

      <div className="pipe-node">
        <div className="panel-kicker">
          <Coins size={13} aria-hidden="true" />
          <span>3 · TEXTILE FX SETTLEMENT</span>
        </div>
        <div className="mono" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
          USDT -&gt; {corridor.symbol} · {corridor.settlementMethod}
        </div>
        <div className="kpi-sub">
          LimitOrderReactor {CONTRACTS.limitOrderReactor.slice(0, 8)}… + ERC-8021
        </div>
      </div>
    </section>
  );
}
