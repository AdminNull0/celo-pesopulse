import { useCallback, useEffect, useState } from 'react';
import { Cpu, ExternalLink, Sparkles } from 'lucide-react';
import {
  CONTRACTS,
  SAMPLE_MAINNET_AGENTS,
  type CorridorSymbol,
} from '../core/constants';
import type { AgentTrustProfile } from '../core/celoRpc';
import { SidebarNav } from './components/SidebarNav';
import { TopUtilityBar } from './components/TopUtilityBar';
import { CommandPalette } from './components/CommandPalette';
import { ProtocolPipeline } from './components/ProtocolPipeline';
import { CorridorSpreadChart } from './components/CorridorSpreadChart';
import { LifecycleStepper } from './components/LifecycleStepper';
import { CorridorMatrix } from './components/CorridorMatrix';
import { X402GateInspector } from './components/X402GateInspector';
import { RegistryProofLedger } from './components/RegistryProofLedger';
import type {
  ConnectedWalletState,
  CorridorsResponse,
  HealthResponse,
  MainnetProofBundle,
  WorkspaceView,
} from './types';

interface AiPreflightState {
  model: string;
  corridor: string;
  midRatePerUsd: number;
  spreadBps: number;
  advisory: string;
  generatedAtIso: string;
}

type EthereumProvider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
};

function getEthereum(): EthereumProvider | undefined {
  return (window as unknown as { ethereum?: EthereumProvider }).ethereum;
}

export function App() {
  const [activeView, setActiveView] = useState<WorkspaceView>('overview');
  const [selectedCorridor, setSelectedCorridor] = useState<CorridorSymbol>('wMXN');
  const [agentAddress, setAgentAddress] = useState<string>(SAMPLE_MAINNET_AGENTS.selfVerified);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [corridors, setCorridors] = useState<CorridorsResponse | null>(null);
  const [proofs, setProofs] = useState<MainnetProofBundle | null>(null);
  const [agentCard, setAgentCard] = useState<Record<string, unknown> | null>(null);
  const [trustProfile, setTrustProfile] = useState<AgentTrustProfile | null>(null);

  const [rpcLatencyMs, setRpcLatencyMs] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [cmdOpen, setCmdOpen] = useState<boolean>(false);

  const [aiBrief, setAiBrief] = useState<AiPreflightState | null>(null);
  const [aiBusy, setAiBusy] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const [wallet, setWallet] = useState<ConnectedWalletState | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);

  const fetchTelemetry = useCallback(async () => {
    setRefreshing(true);
    const t0 = performance.now();
    const [hRes, cRes, pRes, aRes, agRes] = await Promise.allSettled([
      fetch('/api/health').then((r) => r.json()),
      fetch('/api/corridors').then((r) => r.json()),
      fetch('/api/proofs').then((r) => r.json()),
      fetch('/.well-known/agent-card.json').then((r) => r.json()),
      fetch(`/api/agent/${encodeURIComponent(SAMPLE_MAINNET_AGENTS.selfVerified)}`).then((r) => r.json()),
    ]);
    setRpcLatencyMs(Math.round(performance.now() - t0));

    if (hRes.status === 'fulfilled') setHealth(hRes.value as HealthResponse);
    if (cRes.status === 'fulfilled') setCorridors(cRes.value as CorridorsResponse);
    if (pRes.status === 'fulfilled') setProofs(pRes.value as MainnetProofBundle);
    if (aRes.status === 'fulfilled') setAgentCard(aRes.value as Record<string, unknown>);
    if (agRes.status === 'fulfilled') setTrustProfile(agRes.value as AgentTrustProfile);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void fetchTelemetry();
  }, [fetchTelemetry]);

  useEffect(() => {
    function handleShortcut(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    }
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  async function runAiPreflight() {
    setAiBusy(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/corridor-brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromAsset: 'USDT',
          toAsset: selectedCorridor,
          amountUsd: 1000,
          agentTier: trustProfile?.tier ?? 'self_verified',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError((data as { message?: string }).message ?? `AI Gateway returned HTTP ${res.status}`);
      } else {
        setAiBrief(data as AiPreflightState);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Null AI Gateway request failed');
    } finally {
      setAiBusy(false);
    }
  }

  async function addCeloNetwork() {
    setWalletError(null);
    const eth = getEthereum();
    if (!eth) {
      setWalletError('No browser wallet extension detected');
      return;
    }
    try {
      await eth.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: '0xa4ec',
            chainName: 'Celo Mainnet',
            nativeCurrency: { name: 'CELO', symbol: 'CELO', decimals: 18 },
            rpcUrls: ['https://forno.celo.org'],
            blockExplorerUrls: ['https://celoscan.io'],
          },
        ],
      });
    } catch (err) {
      setWalletError(err instanceof Error ? err.message : 'Network add declined');
    }
  }

  async function connectWallet() {
    setWalletError(null);
    const eth = getEthereum();
    if (!eth) {
      setWalletError('Install MetaMask / Rabby to connect');
      return;
    }
    try {
      const accounts = (await eth.request({ method: 'eth_requestAccounts' })) as string[];
      const addr = accounts[0] as `0x${string}` | undefined;
      if (!addr) return;
      const chainIdHex = (await eth.request({ method: 'eth_chainId' })) as string;
      const agData = (await fetch(`/api/agent/${addr}`).then((r) => r.json())) as AgentTrustProfile;
      const celoNum = Number(BigInt(agData.celoBalanceWei)) / 1e18;
      setWallet({
        address: addr,
        chainIdHex,
        celoBalance: celoNum.toFixed(3),
      });
      setAgentAddress(addr);
      setTrustProfile(agData);
    } catch (err) {
      setWalletError(err instanceof Error ? err.message : 'Wallet connection rejected');
    }
  }

  const wMxnRow = corridors?.corridors.find((c) => c.toSymbol === 'wMXN');

  return (
    <div className="app-shell">
      <SidebarNav
        activeView={activeView}
        onSelectView={setActiveView}
        health={health}
        rpcLatencyMs={rpcLatencyMs}
      />

      <div className="main-col">
        <TopUtilityBar
          activeView={activeView}
          wallet={wallet}
          walletError={walletError}
          refreshing={refreshing}
          onAddCeloNetwork={addCeloNetwork}
          onOpenCommandPalette={() => setCmdOpen(true)}
          onRefresh={() => void fetchTelemetry()}
          onConnectWallet={() => void connectWallet()}
        />

        <main className="workspace-body">
          {activeView === 'overview' ? (
            <>
              <div className="hero-headline-row">
                <h1 className="hero-title">
                  Programmable LatAm FX corridors &amp; Self-verified x402 settlement on Celo Mainnet
                </h1>
                <span className={`pill ${health?.status === 'ok' ? 'pill-verified' : 'pill-warn'}`}>
                  {health?.status === 'ok' ? 'PROTOCOL LIVE · 42220' : 'PROBING MAINNET'}
                </span>
              </div>

              {/* Unified 4-Cell Executive KPI Strip */}
              <section className="kpi-unified" aria-label="Live protocol telemetry">
                <div className="kpi-cell">
                  <div className="kpi-label">USD₮ -&gt; wMXN MID RATE</div>
                  <div className="kpi-val kpi-val-jade mono num">
                    {wMxnRow ? `${wMxnRow.midRatePerUsd.toFixed(4)} MXN` : '—'}
                  </div>
                  <div className="kpi-sub">Live FX feed · Ripio wMXN</div>
                </div>

                <div className="kpi-cell">
                  <div className="kpi-label">SELF VERIFIED SPREAD</div>
                  <div className="kpi-val kpi-val-accent mono num">8 bps</div>
                  <div className="kpi-sub">vs 45 bps unverified bots ($0.01 vs $0.05)</div>
                </div>

                <div className="kpi-cell">
                  <div className="kpi-label">X402 SUPPORTED ASSETS</div>
                  <div className="kpi-val mono num">
                    {corridors ? corridors.x402SupportedAssetsCount : '—'}
                  </div>
                  <div className="kpi-sub">Live from api.x402.celo.org/supported</div>
                </div>

                <div className="kpi-cell">
                  <div className="kpi-label">CELO MAINNET BLOCK</div>
                  <div className="kpi-val mono num">
                    {health ? `#${health.blockNumber.toLocaleString()}` : '—'}
                  </div>
                  <div className="kpi-sub">ERC-8021 tag: pesopulse,celo_aofb</div>
                </div>
              </section>

              {/* Twin Diagnostic Row: AI Pre-Flight + System Coordinates */}
              <div className="two-col">
                <section className="panel" aria-labelledby="ai-preflight-heading">
                  <div className="panel-head">
                    <div>
                      <div className="panel-kicker">
                        <Sparkles size={13} aria-hidden="true" />
                        <span>NULL AI GATEWAY · ADVISORY ONLY</span>
                      </div>
                      <h2 id="ai-preflight-heading" className="panel-title">
                        FX Corridor Risk &amp; Slippage Pre-Flight
                      </h2>
                      <p className="panel-sub">
                        Calls Null AI Gateway Service Binding before quoting; on-chain Self Agent ID caps enforce limits independently.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={aiBusy}
                      onClick={() => void runAiPreflight()}
                    >
                      {aiBusy ? 'Running…' : 'Run AI Screen'}
                    </button>
                  </div>

                  {aiError ? (
                    <div className="callout-box callout-danger" role="alert">
                      {aiError}
                    </div>
                  ) : aiBrief ? (
                    <div className="callout-box">
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBlockEnd: '6px' }}>
                        <strong className="mono">{aiBrief.corridor} · {aiBrief.spreadBps} bps</strong>
                        <span className="pill mono">{aiBrief.model}</span>
                      </div>
                      <div>{aiBrief.advisory}</div>
                    </div>
                  ) : (
                    <div className="callout-box">
                      Click <strong>Run AI Screen</strong> to generate a live Null AI Gateway corridor execution brief for{' '}
                      <span className="mono">USDT -&gt; {selectedCorridor}</span>.
                    </div>
                  )}
                </section>

                <section className="panel" aria-labelledby="sys-coords-heading">
                  <div className="panel-head">
                    <div>
                      <div className="panel-kicker">
                        <Cpu size={13} aria-hidden="true" />
                        <span>SYSTEM COORDINATES</span>
                      </div>
                      <h2 id="sys-coords-heading" className="panel-title">
                        Live Deployment Coordinates on Celo Mainnet
                      </h2>
                    </div>
                    <div className="preset-row">
                      <a
                        className="btn btn-sm"
                        href="https://celoscan.io/address/0x8004A169FB4a3325136EB29fA0ceB6D2e539a432"
                        target="_blank"
                        rel="noreferrer"
                      >
                        <span>ERC-8004</span>
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>
                      <a
                        className="btn btn-sm"
                        href="/.well-known/agent-card.json"
                        target="_blank"
                        rel="noreferrer"
                      >
                        <span>Agent Card</span>
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    </div>
                  </div>

                  <div className="kv-list">
                    <div className="kv-row">
                      <span className="kv-key">Self Agent ID Registry</span>
                      <span className="kv-val mono">{CONTRACTS.selfAgentRegistry}</span>
                    </div>
                    <div className="kv-row">
                      <span className="kv-key">Textile FX LimitOrderReactor</span>
                      <span className="kv-val mono">{CONTRACTS.limitOrderReactor}</span>
                    </div>
                    <div className="kv-row">
                      <span className="kv-key">PayTo Treasury</span>
                      <span className="kv-val mono">{health?.payTo ?? SAMPLE_MAINNET_AGENTS.pesoPulsePayTo}</span>
                    </div>
                    <div className="kv-row">
                      <span className="kv-key">x402 Facilitator</span>
                      <span className="kv-val mono">https://api.x402.celo.org</span>
                    </div>
                  </div>
                </section>
              </div>

              <ProtocolPipeline
                selectedCorridor={selectedCorridor}
                trustProfile={trustProfile}
                health={health}
              />

              <CorridorSpreadChart
                corridors={corridors?.corridors ?? []}
                selectedCorridor={selectedCorridor}
                onSelectCorridor={(sym) => setSelectedCorridor(sym)}
                updatedAtUtc={corridors?.fxUpdatedAtUtc ?? null}
              />

              <LifecycleStepper
                proofsBundle={proofs}
                onNavigateView={setActiveView}
              />
            </>
          ) : null}

          {activeView === 'desk' ? (
            <X402GateInspector
              agentAddress={agentAddress}
              onAgentAddressChange={setAgentAddress}
              selectedCorridor={selectedCorridor}
              onCorridorChange={setSelectedCorridor}
              corridors={corridors?.corridors ?? []}
              trustProfile={trustProfile}
              onTrustProfileResolved={setTrustProfile}
              wallet={wallet}
            />
          ) : null}

          {activeView === 'matrix' ? (
            <CorridorMatrix
              corridors={corridors?.corridors ?? []}
              selectedCorridor={selectedCorridor}
              onSelectCorridor={setSelectedCorridor}
              onOpenDeskQuote={(sym) => {
                setSelectedCorridor(sym);
                setActiveView('desk');
              }}
              updatedAtUtc={corridors?.fxUpdatedAtUtc ?? null}
            />
          ) : null}

          {activeView === 'registry' ? (
            <RegistryProofLedger
              contracts={health?.contracts ?? []}
              proofsBundle={proofs}
              agentCardJson={agentCard}
            />
          ) : null}
        </main>
      </div>

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        onSelectView={setActiveView}
        onSelectCorridor={setSelectedCorridor}
        onLoadAgentPreset={(addr) => setAgentAddress(addr)}
        onTriggerAiPreflight={() => {
          setActiveView('overview');
          void runAiPreflight();
        }}
      />
    </div>
  );
}
