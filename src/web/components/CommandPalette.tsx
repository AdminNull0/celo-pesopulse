import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { CORRIDOR_ASSETS, SAMPLE_MAINNET_AGENTS, type CorridorSymbol } from '../../core/constants';
import type { WorkspaceView } from '../types';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelectView: (view: WorkspaceView) => void;
  onSelectCorridor: (symbol: CorridorSymbol) => void;
  onLoadAgentPreset: (address: string) => void;
  onTriggerAiPreflight: () => void;
}

interface PaletteCommand {
  id: string;
  label: string;
  hint: string;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onSelectView,
  onSelectCorridor,
  onLoadAgentPreset,
  onTriggerAiPreflight,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) {
      setQuery('');
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const commands: PaletteCommand[] = [
    { id: 'v-over', label: 'Go to Overview', hint: 'Workspace', run: () => onSelectView('overview') },
    { id: 'v-desk', label: 'Go to Corridor Desk & x402 Gate', hint: 'Workspace', run: () => onSelectView('desk') },
    { id: 'v-mat', label: 'Go to Corridor Matrix', hint: 'Workspace', run: () => onSelectView('matrix') },
    { id: 'v-reg', label: 'Go to Proofs & Registry', hint: 'Workspace', run: () => onSelectView('registry') },
    {
      id: 'a-ai',
      label: 'Run Null AI Risk Pre-Flight',
      hint: 'Null AI Gateway',
      run: () => {
        onTriggerAiPreflight();
      },
    },
    {
      id: 'p-self',
      label: 'Load Real On-Chain Self Holder (8 bps)',
      hint: '0xc1c8…edeb',
      run: () => {
        onLoadAgentPreset(SAMPLE_MAINNET_AGENTS.selfVerified);
        onSelectView('desk');
      },
    },
    {
      id: 'p-8004',
      label: 'Load Real On-Chain ERC-8004 Holder (22 bps)',
      hint: '0x6446…d161',
      run: () => {
        onLoadAgentPreset(SAMPLE_MAINNET_AGENTS.erc8004Only);
        onSelectView('desk');
      },
    },
    {
      id: 'p-bot',
      label: 'Load Unverified Bot Address (45 bps / 403)',
      hint: '0x8EB8…BA4F',
      run: () => {
        onLoadAgentPreset(SAMPLE_MAINNET_AGENTS.pesoPulsePayTo);
        onSelectView('desk');
      },
    },
    ...(Object.keys(CORRIDOR_ASSETS) as CorridorSymbol[]).map((sym) => ({
      id: `c-${sym}`,
      label: `Route USDT -> ${sym} (${CORRIDOR_ASSETS[sym].region})`,
      hint: CORRIDOR_ASSETS[sym].settlementMethod,
      run: () => {
        onSelectCorridor(sym);
        onSelectView('desk');
      },
    })),
  ];

  const q = query.trim().toLowerCase();
  const filtered = q
    ? commands.filter((c) => c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q))
    : commands;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cmdk-dialog" role="dialog" aria-modal="true" aria-label="Command palette">
        <div className="cmdk-head">
          <Search size={16} aria-hidden="true" />
          <input
            className="cmdk-input"
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to view, corridor (wMXN, wBRL), or Self Agent preset…"
          />
          <button type="button" className="btn btn-sm" aria-label="Close command palette" onClick={onClose}>
            <X size={14} aria-hidden="true" />
          </button>
        </div>

        <div className="cmdk-list">
          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              className="cmdk-item"
              onClick={() => {
                item.run();
                onClose();
              }}
            >
              <span>{item.label}</span>
              <span className="pill mono">{item.hint}</span>
            </button>
          ))}
          {filtered.length === 0 ? (
            <div className="panel-sub" style={{ padding: '12px' }}>
              No matching command for "{query}".
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
