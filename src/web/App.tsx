import { useEffect, useState } from 'react';
import type { ContractStatus } from '../core/celoRpc';
import type { CorridorRow } from '../core/fxEngine';
import type { CorridorSymbol } from '../core/constants';
import { CorridorMatrix } from './components/CorridorMatrix';
import { X402GateInspector } from './components/X402GateInspector';
import {
  RegistryProofLedger,
  type MainnetProofBundle,
} from './components/RegistryProofLedger';

interface HealthResponse {
  status: string;
  chainId: number;
  blockNumber: number;
  payTo: string;
  x402Facilitator: { status?: string };
  aiGatewayConfigured: boolean;
  contracts: ContractStatus[];
}

interface CorridorsResponse {
  fxUpdatedAtUtc: string;
  corridors: CorridorRow[];
  x402SupportedAssetsCount: number;
}

export function App() {
  const [activeTab, setActiveTab] = useState<'desk' | 'registry'>('desk');
  const [selectedCorridor, setSelectedCorridor] = useState<CorridorSymbol>('wMXN');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [corridors, setCorridors] = useState<CorridorsResponse | null>(null);
  const [proofs, setProofs] = useState<MainnetProofBundle | null>(null);
  const [agentCard, setAgentCard] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      const [hRes, cRes, pRes, aRes] = await Promise.allSettled([
        fetch('/api/health').then((r) => r.json()),
        fetch('/api/corridors').then((r) => r.json()),
        fetch('/api/proofs').then((r) => r.json()),
        fetch('/.well-known/agent-card.json').then((r) => r.json()),
      ]);
      if (cancelled) return;
      if (hRes.status === 'fulfilled') setHealth(hRes.value as HealthResponse);
      if (cRes.status === 'fulfilled') setCorridors(cRes.value as CorridorsResponse);
      if (pRes.status === 'fulfilled') setProofs(pRes.value as MainnetProofBundle);
      if (aRes.status === 'fulfilled') setAgentCard(aRes.value as Record<string, unknown>);
    }
    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand-group">
          <img className="brand-mark" src="/logo.svg" alt="PesoPulse mark" />
          <div>
            <h1 className="brand-title">PesoPulse</h1>
            <p className="brand-sub">
              LatAm Stablecoin FX Corridor Desk &amp; Self-Verified x402 Gateway · Celo Mainnet
            </p>
          </div>
        </div>

        <div className="topbar-meta">
          <span className={`pill ${health?.status === 'ok' ? 'pill-verified' : 'pill-warn'}`}>
            <span className="dot" aria-hidden="true" />
            {health ? `Celo #${health.blockNumber.toLocaleString()}` : 'Connecting Celo…'}
          </span>
          <span className={`pill ${health?.x402Facilitator?.status === 'ok' ? 'pill-verified' : 'pill-warn'}`}>
            x402.celo.org: {health?.x402Facilitator?.status ?? 'checking'}
          </span>
          <a className="pill link-ext mono" href="/.well-known/agent-card.json" target="_blank" rel="noreferrer">
            agent-card.json
          </a>
        </div>
      </header>

      <section className="kpi-strip" aria-label="Live network metrics">
        <div className="kpi-card">
          <div className="kpi-label">Celo Mainnet Block</div>
          <div className="kpi-value mono num">
            {health ? health.blockNumber.toLocaleString() : '—'}
          </div>
          <div className="kpi-foot">Chain ID 42220 · forno.celo.org</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">x402 Supported Assets</div>
          <div className="kpi-value mono num">
            {corridors ? corridors.x402SupportedAssetsCount : '—'}
          </div>
          <div className="kpi-foot">Live from api.x402.celo.org/supported</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Verified Self Spread</div>
          <div className="kpi-value mono num">8 bps</div>
          <div className="kpi-foot">vs 45 bps unverified bots</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">ERC-8021 Attribution</div>
          <div className="kpi-value mono">pesopulse,celo_aofb</div>
          <div className="kpi-foot">Schema 0 suffix appended to calldata</div>
        </div>
      </section>

      <div className="tabs-bar">
        <div className="tabs-list" role="tablist" aria-label="PesoPulse workspace views">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'desk'}
            className="tab-btn"
            onClick={() => setActiveTab('desk')}
          >
            Corridor Desk &amp; x402 Gate
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'registry'}
            className="tab-btn"
            onClick={() => setActiveTab('registry')}
          >
            On-Chain Registry &amp; Proofs
          </button>
        </div>

        <div className="pill mono">
          PayTo: {health ? `${health.payTo.slice(0, 8)}…${health.payTo.slice(-6)}` : 'resolving…'}
        </div>
      </div>

      <main>
        {activeTab === 'desk' ? (
          <div className="desk-grid">
            <CorridorMatrix
              corridors={corridors?.corridors ?? []}
              selectedCorridor={selectedCorridor}
              onSelectCorridor={setSelectedCorridor}
              updatedAtUtc={corridors?.fxUpdatedAtUtc ?? null}
            />
            <X402GateInspector
              selectedCorridor={selectedCorridor}
              onCorridorChange={setSelectedCorridor}
            />
          </div>
        ) : (
          <RegistryProofLedger
            contracts={health?.contracts ?? []}
            proofsBundle={proofs}
            agentCardJson={agentCard}
          />
        )}
      </main>
    </div>
  );
}
