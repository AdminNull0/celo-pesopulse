import { useState } from 'react';
import { ChevronLeft, ChevronRight, ShieldCheck } from 'lucide-react';
import { CONTRACTS } from '../../core/constants';
import type { MainnetProofBundle, WorkspaceView } from '../types';

interface LifecycleStepperProps {
  proofsBundle: MainnetProofBundle | null;
  onNavigateView: (view: WorkspaceView) => void;
}

const STEPS = [
  {
    id: 'step1',
    title: 'Step #1 · Self Agent ID & ERC-8004 Check',
    summary: `Live eth_call reads SelfAgentRegistry (${CONTRACTS.selfAgentRegistry}) and ERC-8004 (${CONTRACTS.erc8004Identity}) on Celo Mainnet.`,
    badge: 'Tracks A + B',
    targetView: 'desk' as WorkspaceView,
    cta: 'Inspect On-Chain Agent',
  },
  {
    id: 'step2',
    title: 'Step #2 · Tiered HTTP 402 & 403 Institutional Gate',
    summary:
      'Self-verified callers get $0.01 USD₮ / 8 bps & institutional access; unverified bots receive $0.05 USD₮ surcharge or HTTP 403 SELF_AGENT_ID_REQUIRED.',
    badge: 'x402 v2 Protocol',
    targetView: 'desk' as WorkspaceView,
    cta: 'Test Live 402 Gate',
  },
  {
    id: 'step3',
    title: 'Step #3 · Textile FX Quote & Null AI Risk Brief',
    summary: `Verified x402 payment unlocks executable Permit2 + LimitOrderReactor (${CONTRACTS.limitOrderReactor}) calldata and Null AI Gateway corridor risk notes.`,
    badge: 'Textile FX + AI',
    targetView: 'matrix' as WorkspaceView,
    cta: 'Open Corridor Matrix',
  },
  {
    id: 'step4',
    title: 'Step #4 · ERC-8021 Schema 0 Mainnet Settlement Proof',
    summary:
      'Mainnet ERC-8004 registration and live two-agent USD₮ transfers append 0x80218021… attribution suffix with contributor tag celo_f33982a77520.',
    badge: 'Mainnet Attribution',
    targetView: 'registry' as WorkspaceView,
    cta: 'View Proofs & Agent Card',
  },
];

export function LifecycleStepper({ proofsBundle, onNavigateView }: LifecycleStepperProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const current = STEPS[stepIdx] ?? STEPS[0]!;

  return (
    <section className="panel" aria-labelledby="lifecycle-heading">
      <div className="panel-head">
        <div>
          <div className="panel-kicker">
            <ShieldCheck size={13} aria-hidden="true" />
            <span>VERIFIED END-TO-END WORKFLOW</span>
          </div>
          <h2 id="lifecycle-heading" className="panel-title">
            Four-Stage Agentic Settlement Lifecycle
          </h2>
          <p className="panel-sub">
            Zero mocks · Real Celo Mainnet contracts, x402 headers, and ERC-8021 calldata verification
          </p>
        </div>

        <div className="preset-row">
          <button
            type="button"
            className="btn btn-sm"
            disabled={stepIdx === 0}
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
          >
            <ChevronLeft size={14} aria-hidden="true" />
            <span>Prev</span>
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={stepIdx === STEPS.length - 1}
            onClick={() => setStepIdx((i) => Math.min(STEPS.length - 1, i + 1))}
          >
            <span>Next</span>
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="stepper-bar" role="tablist" aria-label="Lifecycle steps">
        {STEPS.map((st, idx) => (
          <button
            key={st.id}
            type="button"
            role="tab"
            className="step-tab"
            aria-selected={idx === stepIdx}
            onClick={() => setStepIdx(idx)}
          >
            {st.title}
          </button>
        ))}
      </div>

      <div className="step-detail-box">
        <div style={{ flex: '1 1 420px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBlockEnd: '4px' }}>
            <strong style={{ fontSize: '0.88rem' }}>{current.title}</strong>
            <span className="pill pill-verified mono">{current.badge}</span>
          </div>
          <p className="panel-sub" style={{ color: 'var(--text-secondary)' }}>
            {current.summary}
          </p>
          {stepIdx === 3 && proofsBundle?.proofs?.length ? (
            <p className="mono kpi-sub" style={{ marginBlockStart: '6px' }}>
              Recorded mainnet proofs: {proofsBundle.proofs.length}
            </p>
          ) : null}
        </div>

        <button
          type="button"
          className="btn btn-jade"
          onClick={() => onNavigateView(current.targetView)}
        >
          <span>{current.cta}</span>
          <ChevronRight size={15} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
