import { Command, PlusCircle, RefreshCw, Wallet } from 'lucide-react';
import type { ConnectedWalletState, WorkspaceView } from '../types';

interface TopUtilityBarProps {
  activeView: WorkspaceView;
  wallet: ConnectedWalletState | null;
  walletError: string | null;
  refreshing: boolean;
  onAddCeloNetwork: () => void;
  onOpenCommandPalette: () => void;
  onRefresh: () => void;
  onConnectWallet: () => void;
}

const VIEW_TITLES: Record<WorkspaceView, string> = {
  overview: 'Overview',
  desk: 'Corridor Desk',
  matrix: 'Corridor Matrix',
  registry: 'Proofs & Registry',
};

export function TopUtilityBar({
  activeView,
  wallet,
  walletError,
  refreshing,
  onAddCeloNetwork,
  onOpenCommandPalette,
  onRefresh,
  onConnectWallet,
}: TopUtilityBarProps) {
  return (
    <header className="topbar">
      <div className="breadcrumb">
        <span className="breadcrumb-root">PesoPulse</span>
        <span className="breadcrumb-sep">/</span>
        <span className="breadcrumb-active">{VIEW_TITLES[activeView]}</span>
      </div>

      <div className="topbar-actions">
        {walletError ? (
          <span className="pill pill-warn" role="status">
            {walletError}
          </span>
        ) : null}

        <button type="button" className="btn" onClick={onAddCeloNetwork}>
          <PlusCircle size={15} aria-hidden="true" />
          <span>Add Celo 42220</span>
        </button>

        <button
          type="button"
          className="btn mono"
          aria-label="Open command palette (Ctrl+K)"
          onClick={onOpenCommandPalette}
        >
          <Command size={14} aria-hidden="true" />
          <span>K</span>
        </button>

        <button
          type="button"
          className="btn"
          aria-label="Refresh live Celo telemetry"
          disabled={refreshing}
          onClick={onRefresh}
        >
          <RefreshCw size={15} aria-hidden="true" />
        </button>

        <button type="button" className="btn btn-primary" onClick={onConnectWallet}>
          <Wallet size={15} aria-hidden="true" />
          <span>
            {wallet
              ? `${wallet.address.slice(0, 6)}…${wallet.address.slice(-4)} (${wallet.celoBalance} CELO)`
              : 'Connect Wallet'}
          </span>
        </button>
      </div>
    </header>
  );
}
