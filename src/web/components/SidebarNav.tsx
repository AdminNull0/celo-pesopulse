import {
  Activity,
  ArrowRightLeft,
  ExternalLink,
  LayoutGrid,
  ShieldCheck,
  TableProperties,
} from 'lucide-react';
import type { HealthResponse, WorkspaceView } from '../types';

interface SidebarNavProps {
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  health: HealthResponse | null;
  rpcLatencyMs: number | null;
}

const NAV_ITEMS: Array<{ id: WorkspaceView; label: string; Icon: typeof LayoutGrid }> = [
  { id: 'overview', label: 'Overview', Icon: LayoutGrid },
  { id: 'desk', label: 'Corridor Desk', Icon: ArrowRightLeft },
  { id: 'matrix', label: 'Corridor Matrix', Icon: TableProperties },
  { id: 'registry', label: 'Proofs & Registry', Icon: ShieldCheck },
];

export function SidebarNav({
  activeView,
  onSelectView,
  health,
  rpcLatencyMs,
}: SidebarNavProps) {
  return (
    <aside className="sidebar" aria-label="Workspace navigation">
      <div>
        <div className="sidebar-brand">
          <img className="brand-mark" src="/logo.svg" alt="PesoPulse mark" />
          <div>
            <p className="brand-name">PesoPulse</p>
            <p className="brand-net">CELO MAINNET</p>
          </div>
        </div>

        <div className="nav-section-label">WORKSPACE</div>
        <nav className="nav-list">
          {NAV_ITEMS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className="nav-item"
              aria-current={activeView === id ? 'page' : undefined}
              onClick={() => onSelectView(id)}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </div>

      <div className="sidebar-network" aria-label="Celo Mainnet connection telemetry">
        <div className="net-title-row">
          <span>NETWORK</span>
          <span className="net-dot" aria-hidden="true" />
        </div>
        <div className="net-name">Celo Mainnet · 42220</div>
        <div className="net-meta mono">
          {health ? `block #${health.blockNumber.toLocaleString()}` : 'connecting…'}
          {rpcLatencyMs !== null ? ` · ${rpcLatencyMs}ms` : ''}
        </div>
        <div className="net-meta mono" style={{ marginBlockStart: '2px' }}>
          <Activity size={11} style={{ verticalAlign: 'middle', marginInlineEnd: '4px' }} aria-hidden="true" />
          x402: {health?.x402Facilitator?.status ?? 'probing'}
        </div>
        <a
          className="net-link"
          href="https://celoscan.io/address/0x8EB881BD803c3A629b1835a348D1C8F3E8f1BA4F"
          target="_blank"
          rel="noreferrer"
        >
          <span>Celoscan</span>
          <ExternalLink size={12} aria-hidden="true" />
        </a>
      </div>
    </aside>
  );
}
