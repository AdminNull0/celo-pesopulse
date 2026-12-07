import { useState } from 'react';
import {
  SAMPLE_MAINNET_AGENTS,
  type CorridorSymbol,
  type SettlementSymbol,
} from '../../core/constants';
import type { AgentTrustProfile } from '../../core/celoRpc';

interface X402GateInspectorProps {
  selectedCorridor: CorridorSymbol;
  onCorridorChange: (symbol: CorridorSymbol) => void;
}

interface HttpProbeResult {
  endpoint: string;
  status: number;
  paymentRequiredHeader: string | null;
  agentTierHeader: string | null;
  body: Record<string, unknown>;
}

interface AiBriefResult {
  provider: string;
  model: string;
  advisory: string;
  midRatePerUsd: number;
  spreadBps: number;
}

export function X402GateInspector({
  selectedCorridor,
  onCorridorChange,
}: X402GateInspectorProps) {
  const [agentAddress, setAgentAddress] = useState<string>(SAMPLE_MAINNET_AGENTS.selfVerified);
  const [fromAsset, setFromAsset] = useState<SettlementSymbol>('USDT');
  const [amountUsd, setAmountUsd] = useState<string>('500');
  const [paymentTxHash, setPaymentTxHash] = useState<string>('');

  const [trustProfile, setTrustProfile] = useState<AgentTrustProfile | null>(null);
  const [probeResult, setProbeResult] = useState<HttpProbeResult | null>(null);
  const [aiBrief, setAiBrief] = useState<AiBriefResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);

  async function inspectAgentAndChallenge(institutionalOnly: boolean, includeTxProof: boolean) {
    setBusy(true);
    setErrorMsg(null);
    try {
      const agentRes = await fetch(`/api/agent/${encodeURIComponent(agentAddress.trim())}`);
      const agentData = await agentRes.json();
      if (!agentRes.ok) {
        setErrorMsg((agentData as { message?: string }).message ?? 'Invalid Celo EVM address');
        setTrustProfile(null);
        setBusy(false);
        return;
      }
      setTrustProfile(agentData as AgentTrustProfile);

      const endpoint = institutionalOnly ? '/api/corridors/institutional-quote' : '/api/corridors/quote';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (includeTxProof && paymentTxHash.trim()) {
        headers['X-PAYMENT'] = JSON.stringify({
          type: 'celo_tx',
          txHash: paymentTxHash.trim(),
        });
      }

      const quoteRes = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          agentAddress: agentAddress.trim(),
          fromAsset,
          toAsset: selectedCorridor,
          amountUsd: Math.max(1, Number(amountUsd) || 250),
        }),
      });
      const body = (await quoteRes.json()) as Record<string, unknown>;
      setProbeResult({
        endpoint,
        status: quoteRes.status,
        paymentRequiredHeader: quoteRes.headers.get('PAYMENT-REQUIRED'),
        agentTierHeader: quoteRes.headers.get('X-Agent-Tier'),
        body,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  }

  async function requestAiBrief() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/ai/corridor-brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromAsset,
          toAsset: selectedCorridor,
          amountUsd: Math.max(1, Number(amountUsd) || 250),
          agentTier: trustProfile?.tier ?? 'unverified',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg((data as { message?: string }).message ?? `AI brief HTTP ${res.status}`);
      } else {
        setAiBrief(data as AiBriefResult);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI Gateway request failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" aria-labelledby="x402-gate-heading">
      <div className="panel-head">
        <div>
          <h2 id="x402-gate-heading" className="panel-title">
            Self Agent ID + x402 Live Policy Probe
          </h2>
          <p className="panel-sub">
            Reads Celo Mainnet Self &amp; ERC-8004 registries on-chain and issues real HTTP 402 / 403 challenges
          </p>
        </div>
      </div>

      <div className="field-grid">
        <div className="field-full">
          <label className="field-label" htmlFor="agent-address-input">
            Caller Agent Address (Celo Mainnet)
          </label>
          <input
            id="agent-address-input"
            className="input-ctrl mono"
            type="text"
            value={agentAddress}
            onChange={(e) => setAgentAddress(e.target.value)}
            placeholder="0x…"
          />
          <div className="preset-row">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setAgentAddress(SAMPLE_MAINNET_AGENTS.selfVerified)}
            >
              Self Holder (On-Chain)
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setAgentAddress(SAMPLE_MAINNET_AGENTS.erc8004Only)}
            >
              ERC-8004 Holder
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setAgentAddress(SAMPLE_MAINNET_AGENTS.pesoPulsePayTo)}
            >
              Unverified Address
            </button>
          </div>
        </div>

        <div>
          <label className="field-label" htmlFor="from-asset-select">
            Settlement Asset
          </label>
          <select
            id="from-asset-select"
            className="select-ctrl"
            value={fromAsset}
            onChange={(e) => setFromAsset(e.target.value as SettlementSymbol)}
          >
            <option value="USDT">USDT (Celo Mainnet)</option>
            <option value="USDC">USDC (Celo Mainnet)</option>
          </select>
        </div>

        <div>
          <label className="field-label" htmlFor="to-corridor-select">
            Target Corridor Token
          </label>
          <select
            id="to-corridor-select"
            className="select-ctrl"
            value={selectedCorridor}
            onChange={(e) => onCorridorChange(e.target.value as CorridorSymbol)}
          >
            <option value="wMXN">wMXN (Mexico)</option>
            <option value="wBRL">wBRL (Brazil)</option>
            <option value="wCOP">wCOP (Colombia)</option>
            <option value="wARS">wARS (Argentina)</option>
            <option value="COPm">COPm (Mento COP)</option>
            <option value="cNGN">cNGN (Nigeria)</option>
            <option value="IDRX">IDRX (Indonesia)</option>
          </select>
        </div>

        <div>
          <label className="field-label" htmlFor="amount-usd-input">
            Quote Notional (USD)
          </label>
          <input
            id="amount-usd-input"
            className="input-ctrl mono"
            type="number"
            min="1"
            max="1000000"
            value={amountUsd}
            onChange={(e) => setAmountUsd(e.target.value)}
          />
        </div>

        <div>
          <label className="field-label" htmlFor="tx-proof-input">
            Optional Celo Mainnet Payment TxHash
          </label>
          <input
            id="tx-proof-input"
            className="input-ctrl mono"
            type="text"
            value={paymentTxHash}
            onChange={(e) => setPaymentTxHash(e.target.value)}
            placeholder="0x… (verifies real Transfer log)"
          />
        </div>
      </div>

      <div className="actions-row">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => inspectAgentAndChallenge(false, Boolean(paymentTxHash.trim()))}
        >
          {busy ? 'Checking Chain…' : 'Probe x402 Quote (402 / Settle)'}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={busy}
          onClick={() => inspectAgentAndChallenge(true, false)}
        >
          Test Self-Only Institutional Gate
        </button>
        <button type="button" className="btn" disabled={busy} onClick={requestAiBrief}>
          Null AI Risk Brief
        </button>
      </div>

      {errorMsg ? (
        <div className="pill pill-danger" role="alert">
          {errorMsg}
        </div>
      ) : null}

      {trustProfile ? (
        <div className="trust-grid" aria-label="Resolved on-chain trust profile">
          <div className="trust-cell">
            <div className="kpi-label">Resolved Tier</div>
            <div className="mono">{trustProfile.tier}</div>
          </div>
          <div className="trust-cell">
            <div className="kpi-label">Self / ERC-8004 NFTs</div>
            <div className="mono num">
              {trustProfile.selfAgentBalance} / {trustProfile.erc8004Balance}
            </div>
          </div>
          <div className="trust-cell">
            <div className="kpi-label">Fee &amp; Spread</div>
            <div className="mono num">
              ${trustProfile.quoteFeeUsd} · {trustProfile.spreadBps} bps
            </div>
          </div>
        </div>
      ) : null}

      {aiBrief ? (
        <div className="note-box">
          <div className="kpi-label">
            Null AI Gateway Brief · {aiBrief.model} ({aiBrief.spreadBps} bps)
          </div>
          <p>{aiBrief.advisory}</p>
        </div>
      ) : null}

      {probeResult ? (
        <div style={{ marginBlockStart: '12px' }}>
          <div className="preset-row" style={{ marginBlockEnd: '6px' }}>
            <span
              className={`pill mono ${
                probeResult.status === 200
                  ? 'pill-verified'
                  : probeResult.status === 402
                    ? 'pill-warn'
                    : 'pill-danger'
              }`}
            >
              HTTP {probeResult.status} · {probeResult.endpoint}
            </span>
            {probeResult.agentTierHeader ? (
              <span className="pill mono">X-Agent-Tier: {probeResult.agentTierHeader}</span>
            ) : null}
          </div>
          <pre className="code-block">
            {JSON.stringify(probeResult.body, null, 2)}
          </pre>
        </div>
      ) : null}
    </section>
  );
}
