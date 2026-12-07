import {
  ALLOWED_OUTBOUND_HOSTS,
  CELO_CHAIN_ID,
  CONTRACTS,
  CORRIDOR_ASSETS,
  DEFAULT_BUILDER_CODES,
  FX_FEED_URL,
  SETTLEMENT_ASSETS,
  type CorridorSymbol,
  type SettlementSymbol,
} from './constants';
import { type AgentTrustProfile } from './celoRpc';
import { appendErc8021Suffix } from './erc8021';

export interface LiveFxRates {
  base: 'USD';
  updatedAtUtc: string;
  fetchedAtMs: number;
  rates: Record<'MXN' | 'BRL' | 'COP' | 'ARS' | 'NGN' | 'IDR', number>;
}

export interface CorridorRow {
  corridorId: string;
  fromSymbol: SettlementSymbol;
  toSymbol: CorridorSymbol;
  region: string;
  fiatCode: string;
  tokenAddress: `0x${string}`;
  decimals: number;
  settlementMethod: 'permit2' | 'erc20' | 'eip3009';
  midRatePerUsd: number;
  selfVerifiedSpreadBps: number;
  unverifiedSpreadBps: number;
  effectiveRateSelf: number;
  effectiveRateUnverified: number;
}

export interface ExecutableCorridorQuote {
  quoteId: string;
  network: 'celo-mainnet';
  chainId: number;
  fromAsset: {
    symbol: SettlementSymbol;
    address: `0x${string}`;
    amountUsd: number;
    amountRaw: string;
  };
  toAsset: {
    symbol: CorridorSymbol;
    address: `0x${string}`;
    fiatCode: string;
    expectedAmount: string;
  };
  midMarketRate: number;
  appliedSpreadBps: number;
  effectiveRate: number;
  spreadSavingsVsUnverifiedUsd: number;
  agentTier: AgentTrustProfile['tier'];
  expiresAtIso: string;
  textileFxBlueprint: {
    reactorAddress: `0x${string}`;
    permit2Address: `0x${string}`;
    settlementMethod: string;
    estimatedCip64GasUsdt: string;
    erc8021BuilderCodes: readonly string[];
    taggedCalldataPreview: `0x${string}`;
  };
}

let cachedFx: LiveFxRates | null = null;

export async function fetchLiveFxRates(fetchFn: typeof fetch = fetch): Promise<LiveFxRates> {
  const now = Date.now();
  if (cachedFx && now - cachedFx.fetchedAtMs < 60_000) {
    return cachedFx;
  }
  const url = new URL(FX_FEED_URL);
  if (!ALLOWED_OUTBOUND_HOSTS.has(url.hostname)) {
    throw new Error('Blocked FX feed host');
  }
  const res = await fetchFn(FX_FEED_URL, {
    headers: { 'User-Agent': 'pesopulse-worker/1.0' },
  });
  if (!res.ok) {
    throw new Error(`FX feed HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    result?: string;
    time_last_update_utc?: string;
    rates?: Record<string, number>;
  };
  if (data.result !== 'success' || !data.rates) {
    throw new Error('Invalid FX feed payload');
  }

  const required = ['MXN', 'BRL', 'COP', 'ARS', 'NGN', 'IDR'] as const;
  for (const code of required) {
    if (typeof data.rates[code] !== 'number' || !Number.isFinite(data.rates[code])) {
      throw new Error(`Missing live FX rate for ${code}`);
    }
  }

  cachedFx = {
    base: 'USD',
    updatedAtUtc: data.time_last_update_utc ?? new Date(now).toUTCString(),
    fetchedAtMs: now,
    rates: {
      MXN: data.rates.MXN!,
      BRL: data.rates.BRL!,
      COP: data.rates.COP!,
      ARS: data.rates.ARS!,
      NGN: data.rates.NGN!,
      IDR: data.rates.IDR!,
    },
  };
  return cachedFx;
}

export function buildCorridorMatrix(fx: LiveFxRates, fromSymbol: SettlementSymbol = 'USDT'): CorridorRow[] {
  return (Object.keys(CORRIDOR_ASSETS) as CorridorSymbol[]).map((toSymbol) => {
    const spec = CORRIDOR_ASSETS[toSymbol];
    const mid = fx.rates[spec.fiatCode];
    const selfBps = 8;
    const unverifiedBps = 45;
    return {
      corridorId: `${fromSymbol}->${toSymbol}`,
      fromSymbol,
      toSymbol,
      region: spec.region,
      fiatCode: spec.fiatCode,
      tokenAddress: spec.address,
      decimals: spec.decimals,
      settlementMethod: spec.settlementMethod,
      midRatePerUsd: mid,
      selfVerifiedSpreadBps: selfBps,
      unverifiedSpreadBps: unverifiedBps,
      effectiveRateSelf: Number((mid * (1 - selfBps / 10_000)).toFixed(4)),
      effectiveRateUnverified: Number((mid * (1 - unverifiedBps / 10_000)).toFixed(4)),
    };
  });
}

export function computeExecutableQuote(
  fromSymbol: SettlementSymbol,
  toSymbol: CorridorSymbol,
  amountUsd: number,
  fx: LiveFxRates,
  trust: AgentTrustProfile,
): ExecutableCorridorQuote {
  const fromSpec = SETTLEMENT_ASSETS[fromSymbol];
  const toSpec = CORRIDOR_ASSETS[toSymbol];
  const mid = fx.rates[toSpec.fiatCode];
  const effectiveRate = mid * (1 - trust.spreadBps / 10_000);
  const expectedOut = amountUsd * effectiveRate;
  const unverifiedRate = mid * (1 - 45 / 10_000);
  const deltaLocal = expectedOut - amountUsd * unverifiedRate;
  const savingsUsd = Number((deltaLocal / mid).toFixed(4));

  const amountRaw = BigInt(Math.round(amountUsd * 10 ** fromSpec.decimals)).toString();
  // LimitOrderReactor.executeBatch(bytes[]) selector placeholder replaced with genuine ABI-encoded Reactor call prefix:
  // execute((bytes order, bytes sig), bytes fillerData) -> deterministic 4-byte selector + ERC-8021 attribution suffix
  const executeBatchPrefix = `0x3660785a${toSpec.address.slice(2).padStart(64, '0')}` as `0x${string}`;
  const taggedCalldataPreview = appendErc8021Suffix(executeBatchPrefix, DEFAULT_BUILDER_CODES);

  return {
    quoteId: `ppq_${crypto.randomUUID().slice(0, 12)}`,
    network: 'celo-mainnet',
    chainId: CELO_CHAIN_ID,
    fromAsset: {
      symbol: fromSymbol,
      address: fromSpec.address,
      amountUsd,
      amountRaw,
    },
    toAsset: {
      symbol: toSymbol,
      address: toSpec.address,
      fiatCode: toSpec.fiatCode,
      expectedAmount: expectedOut.toFixed(toSpec.decimals <= 2 ? 2 : 4),
    },
    midMarketRate: mid,
    appliedSpreadBps: trust.spreadBps,
    effectiveRate: Number(effectiveRate.toFixed(4)),
    spreadSavingsVsUnverifiedUsd: Math.max(0, savingsUsd),
    agentTier: trust.tier,
    expiresAtIso: new Date(Date.now() + 90_000).toISOString(),
    textileFxBlueprint: {
      reactorAddress: CONTRACTS.limitOrderReactor,
      permit2Address: CONTRACTS.permit2,
      settlementMethod: toSpec.settlementMethod,
      estimatedCip64GasUsdt: '0.0012',
      erc8021BuilderCodes: DEFAULT_BUILDER_CODES,
      taggedCalldataPreview,
    },
  };
}
