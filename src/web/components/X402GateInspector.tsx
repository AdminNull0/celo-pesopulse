import { useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Fingerprint,
  Lock,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { encodeFunctionData, parseAbi } from 'viem';
import {
  SAMPLE_MAINNET_AGENTS,
  SETTLEMENT_ASSETS,
  type CorridorSymbol,
  type SettlementSymbol,
} from '../../core/constants';
import { appendErc8021Suffix } from '../../core/erc8021';
import type { AgentTrustProfile } from '../../core/celoRpc';
import type { CorridorRow } from '../../core/fxEngine';
import type { ConnectedWalletState } from '../types';

interface X402GateInspectorProps {
  agentAddress: string;
  onAgentAddressChange: (addr: string) => void;
  selectedCorridor: CorridorSymbol;
  onCorridorChange: (symbol: CorridorSymbol) => void;
  corridors: CorridorRow[];
  trustProfile: AgentTrustProfile | null;
  onTrustProfileResolved: (profile: AgentTrustProfile | null) => void;
  wallet: ConnectedWalletState | null;
}

interface HttpProbeResult {
  endpoint: string;
  status: number;
  agentTierHeader: string | null;
  body: Record<string, unknown>;
}

const ERC20_TRANSFER_ABI = parseAbi(['function transfer(address to, uint256 value) returns (bool)']);

export function X402GateInspector({
  agentAddress,
  onAgentAddressChange,
  selectedCorridor,
  onCorridorChange,
  corridors,
  trustProfile,
  onTrustProfileResolved,
  wallet,
}: X402GateInspectorProps) {
  const [fromAsset, setFromAsset] = useState<SettlementSymbol>('USDT');
  const [amountUsd, setAmountUsd] = useState<string>('500');
  const [paymentTxHash, setPaymentTxHash] = useState<string>('');
  const [probeResult, setProbeResult] = useState<HttpProbeResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);

  const activeCorridor = corridors.find((c) => c.toSymbol === selectedCorridor);
  const parsedAmount = Math.max(1, Number(amountUsd) || 500);
  const previewRate =
    trustProfile?.tier === 'self_verified'
      ? activeCorridor?.effectiveRateSelf
      : activeCorridor?.effectiveRateUnverified;
  const previewPayout = previewRate ? (parsedAmount * previewRate).toFixed(2) : '—';

  async function inspectOnly() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/agent/${encodeURIComponent(agentAddress.trim())}`);
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg((data as { message?: string }).message ?? 'Invalid Celo EVM address');
        onTrustProfileResolved(null);
      } else {
        onTrustProfileResolved(data as AgentTrustProfile);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Agent lookup failed');
    } finally {
      setBusy(false);
    }
  }

  async function runQuoteProbe(institutionalOnly: boolean, txOverride?: string) {
    setBusy(true);
    setErrorMsg(null);
    try {
      const agentRes = await fetch(`/api/agent/${encodeURIComponent(agentAddress.trim())}`);
      const agentData = await agentRes.json();
      if (!agentRes.ok) {
        setErrorMsg((agentData as { message?: string }).message ?? 'Invalid Celo EVM address');
        onTrustProfileResolved(null);
        setBusy(false);
        return;
      }
      onTrustProfileResolved(agentData as AgentTrustProfile);

      const endpoint = institutionalOnly ? '/api/corridors/institutional-quote' : '/api/corridors/quote';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const txToUse = (txOverride ?? paymentTxHash).trim();
      if (txToUse) {
        headers['X-PAYMENT'] = JSON.stringify({ type: 'celo_tx', txHash: txToUse });
      }

      const quoteRes = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          agentAddress: agentAddress.trim(),
          fromAsset,
          toAsset: selectedCorridor,
          amountUsd: parsedAmount,
        }),
      });
      const body = (await quoteRes.json()) as Record<string, unknown>;
      setProbeResult({
        endpoint,
        status: quoteRes.status,
        agentTierHeader: quoteRes.headers.get('X-Agent-Tier'),
        body,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'x402 probe failed');
    } finally {
      setBusy(false);
    }
  }

  async function payFeeWithConnectedWallet() {
    const eth = (window as unknown as {
      ethereum?: { request: (args: { method: string; params?: unknown[] }) => Promise<unknown> };
    }).ethereum;
    if (!eth || !wallet) {
      setErrorMsg('Connect an EVM wallet on Celo Mainnet first.');
      return;
    }
    const accept = (
      probeResult?.body?.accepts as Array<{ payTo: `0x${string}`; amount: string; asset: `0x${string}` }> | undefined
    )?.[0];
    if (!accept) {
      setErrorMsg('Click Probe x402 Quote first to fetch the signed invoice requirement.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const calldata = encodeFunctionData({
        abi: ERC20_TRANSFER_ABI,
        functionName: 'transfer',
        args: [accept.payTo, BigInt(accept.amount)],
      });
      const taggedData = appendErc8021Suffix(calldata, ['pesopulse', 'celo_aofb']);
      const txHash = (await eth.request({
        method: 'eth_sendTransaction',
        params: [
          {
            from: wallet.address,
            to: SETTLEMENT_ASSETS[fromAsset].address,
            data: taggedData,
          },
        ],
      })) as string;
      setPaymentTxHash(txHash);
      await runQuoteProbe(false, txHash);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Wallet transaction rejected');
    } finally {
      setBusy(false);
    }
  }

  const firstAccept = (
    probeResult?.body?.accepts as
      | Array<{ payTo: string; amount: string; asset: string; extra?: { spreadBps?: number } }>
      | undefined
  )?.[0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="three-col">
        {/* Card 1: Agent Identity Verification */}
        <section className="panel" aria-labelledby="desk-step-1">
          <div className="panel-kicker">
            <Fingerprint size={13} aria-hidden="true" />
            <span>1 · IDENTITY VERIFICATION</span>
          </div>
          <h2 id="desk-step-1" className="panel-title">
            Self Agent ID &amp; ERC-8004
          </h2>
          <p className="panel-sub" style={{ marginBlockEnd: '12px' }}>
            Inspect real Celo Mainnet registries before quoting
          </p>

          <div className="field-stack">
            <div>
              <label className="field-label" htmlFor="desk-agent-addr">
                Caller Agent Address
              </label>
              <input
                id="desk-agent-addr"
                className="input-ctrl mono"
                type="text"
                value={agentAddress}
                onChange={(e) => onAgentAddressChange(e.target.value)}
                placeholder="0x…"
              />
            </div>

            <div className="preset-row">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onAgentAddressChange(SAMPLE_MAINNET_AGENTS.selfVerified)}
              >
                Self Holder
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onAgentAddressChange(SAMPLE_MAINNET_AGENTS.erc8004Only)}
              >
                ERC-8004
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onAgentAddressChange(SAMPLE_MAINNET_AGENTS.pesoPulsePayTo)}
              >
                Unverified
              </button>
              {wallet ? (
                <button
                  type="button"
                  className="btn btn-sm btn-jade"
                  onClick={() => onAgentAddressChange(wallet.address)}
                >
                  Use Connected
                </button>
              ) : null}
            </div>

            <button type="button" className="btn" disabled={busy} onClick={inspectOnly}>
              {busy ? 'Reading Celo RPC…' : 'Resolve On-Chain Tier'}
            </button>

            {trustProfile ? (
              <div className="callout-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBlockEnd: '4px' }}>
                  <span>Tier</span>
                  <span className="mono">{trustProfile.tier}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Self / 8004 / Spread</span>
                  <span className="mono num">
                    {trustProfile.selfAgentBalance} / {trustProfile.erc8004Balance} · {trustProfile.spreadBps} bps
                  </span>
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {/* Card 2: Corridor Quote & HTTP 402 Gate */}
        <section className="panel" aria-labelledby="desk-step-2">
          <div className="panel-kicker">
            <Coins size={13} aria-hidden="true" />
            <span>2 · CORRIDOR &amp; X402 GATE</span>
          </div>
          <h2 id="desk-step-2" className="panel-title">
            Textile FX Route Execution
          </h2>
          <p className="panel-sub" style={{ marginBlockEnd: '12px' }}>
            Live market FX + HTTP 402 / 403 policy challenge
          </p>

          <div className="field-stack">
            <div className="field-row-2">
              <div>
                <label className="field-label" htmlFor="desk-from-asset">
                  Pay Asset
                </label>
                <select
                  id="desk-from-asset"
                  className="select-ctrl"
                  value={fromAsset}
                  onChange={(e) => setFromAsset(e.target.value as SettlementSymbol)}
                >
                  <option value="USDT">USD₮ (Celo)</option>
                  <option value="USDC">USDC (Celo)</option>
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="desk-to-corridor">
                  Target Token
                </label>
                <select
                  id="desk-to-corridor"
                  className="select-ctrl"
                  value={selectedCorridor}
                  onChange={(e) => onCorridorChange(e.target.value as CorridorSymbol)}
                >
                  <option value="wMXN">wMXN · MXN</option>
                  <option value="wBRL">wBRL · BRL</option>
                  <option value="wCOP">wCOP · COP</option>
                  <option value="wARS">wARS · ARS</option>
                  <option value="COPm">COPm · Mento</option>
                  <option value="cNGN">cNGN · NGN</option>
                  <option value="IDRX">IDRX · IDR</option>
                </select>
              </div>
            </div>

            <div className="field-row-2">
              <div>
                <label className="field-label" htmlFor="desk-amount-usd">
                  Notional (USD)
                </label>
                <input
                  id="desk-amount-usd"
                  className="input-ctrl mono"
                  type="number"
                  min="1"
                  max="1000000"
                  value={amountUsd}
                  onChange={(e) => setAmountUsd(e.target.value)}
                />
              </div>
              <div>
                <span className="field-label">Est. Output</span>
                <div className="input-ctrl mono num" style={{ display: 'flex', alignItems: 'center' }}>
                  {previewPayout} {selectedCorridor}
                </div>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => runQuoteProbe(false)}
            >
              {busy ? 'Probing x402 Gate…' : 'Probe x402 Quote (402 / Settle)'}
            </button>

            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => runQuoteProbe(true)}
            >
              <Lock size={14} aria-hidden="true" />
              <span>Test Self Institutional Gate (403)</span>
            </button>
          </div>
        </section>

        {/* Card 3: Settlement Proof & On-Chain Payment */}
        <section className="panel" aria-labelledby="desk-step-3">
          <div className="panel-kicker">
            <Send size={13} aria-hidden="true" />
            <span>3 · VERIFY OR PAY ON-CHAIN</span>
          </div>
          <h2 id="desk-step-3" className="panel-title">
            Mainnet Receipt &amp; ERC-8021
          </h2>
          <p className="panel-sub" style={{ marginBlockEnd: '12px' }}>
            Verify real Celo Transfer logs or sign via wallet
          </p>

          <div className="field-stack">
            <div>
              <label className="field-label" htmlFor="desk-tx-hash">
                Celo Mainnet Payment TxHash
              </label>
              <input
                id="desk-tx-hash"
                className="input-ctrl mono"
                type="text"
                value={paymentTxHash}
                onChange={(e) => setPaymentTxHash(e.target.value)}
                placeholder="0x… (64 hex chars)"
              />
            </div>

            <button
              type="button"
              className="btn"
              disabled={busy || !paymentTxHash.trim()}
              onClick={() => runQuoteProbe(false)}
            >
              Verify Tx Receipt &amp; Settle Quote
            </button>

            <button
              type="button"
              className="btn btn-jade"
              disabled={busy || !wallet || !firstAccept}
              onClick={payFeeWithConnectedWallet}
            >
              {wallet ? 'Pay Fee + ERC-8021 via Wallet' : 'Connect Wallet to Pay Fee'}
            </button>

            <div className="panel-sub mono">
              Tags appended: pesopulse,celo_aofb (Schema 0)
            </div>
          </div>
        </section>
      </div>

      {errorMsg ? (
        <div className="callout-box callout-danger" role="alert">
          {errorMsg}
        </div>
      ) : null}

      {/* Structured Policy & Invoice Decision Card */}
      {probeResult ? (
        <section className="panel" aria-labelledby="decision-card-heading">
          <div className="panel-head">
            <div>
              <div className="panel-kicker">
                {probeResult.status === 200 ? (
                  <CheckCircle2 size={13} aria-hidden="true" />
                ) : (
                  <ShieldAlert size={13} aria-hidden="true" />
                )}
                <span>X402 GATEWAY RESPONSE · {probeResult.endpoint}</span>
              </div>
              <h3 id="decision-card-heading" className="panel-title">
                {probeResult.status === 200
                  ? 'Payment Verified & Executable Corridor Quote Issued'
                  : probeResult.status === 402
                    ? 'HTTP 402 Payment Required — Invoice Generated'
                    : 'HTTP 403 Forbidden — Self Agent ID Gate Enforced'}
              </h3>
            </div>

            <div className="preset-row">
              <span
                className={`pill mono ${
                  probeResult.status === 200
                    ? 'pill-verified'
                    : probeResult.status === 402
                      ? 'pill-warn'
                      : 'pill-danger'
                }`}
              >
                HTTP {probeResult.status}
              </span>
              {probeResult.agentTierHeader ? (
                <span className="pill mono">{probeResult.agentTierHeader}</span>
              ) : null}
            </div>
          </div>

          <div className="decision-grid">
            <div className="decision-cell">
              <div className="kpi-label">REQUIRED FEE / ASSET</div>
              <div className="kpi-val mono num">
                {trustProfile ? `$${trustProfile.quoteFeeUsd} ${fromAsset}` : '—'}
              </div>
              <div className="kpi-sub mono">
                {firstAccept ? `raw ${firstAccept.amount} · eip3009` : 'Self-verified only'}
              </div>
            </div>

            <div className="decision-cell">
              <div className="kpi-label">APPLIED SPREAD &amp; QUOTA</div>
              <div className="kpi-val mono num">
                {trustProfile ? `${trustProfile.spreadBps} bps · ${trustProfile.rateLimitPerMin}/min` : '—'}
              </div>
              <div className="kpi-sub">
                {trustProfile?.institutionalAllowed ? 'Institutional route unlocked' : 'Institutional route blocked (403)'}
              </div>
            </div>

            <div className="decision-cell">
              <div className="kpi-label">PAYTO DESTINATION</div>
              <div className="kpi-val mono">
                {firstAccept ? `${firstAccept.payTo.slice(0, 8)}…${firstAccept.payTo.slice(-6)}` : 'SelfAgentRegistry'}
              </div>
              <div className="kpi-sub mono">eip155:42220 · Celo Mainnet</div>
            </div>
          </div>

          <details className="raw-disclosure">
            <summary>Inspect raw x402 / JSON wire response</summary>
            <pre className="code-block">{JSON.stringify(probeResult.body, null, 2)}</pre>
          </details>
        </section>
      ) : null}
    </div>
  );
}
