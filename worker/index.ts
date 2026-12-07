import { z } from 'zod';
import {
  ALLOWED_OUTBOUND_HOSTS,
  CELO_CAIP2,
  CELO_CHAIN_ID,
  CELO_RPC_URL,
  CONTRACTS,
  CORRIDOR_ASSETS,
  DEFAULT_BUILDER_CODES,
  DEFAULT_PAYTO_ADDRESS,
  NULL_AI_GATEWAY_URL,
  SETTLEMENT_ASSETS,
  X402_FACILITATOR_URL,
  type CorridorSymbol,
  type SettlementSymbol,
} from '../src/core/constants';
import {
  getAgentTrustProfile,
  getCeloBlockNumber,
  inspectCoreContracts,
  isEvmAddress,
} from '../src/core/celoRpc';
import {
  buildCorridorMatrix,
  computeExecutableQuote,
  fetchLiveFxRates,
} from '../src/core/fxEngine';
import {
  buildX402Requirements,
  encodePaymentRequiredHeader,
  verifyX402PaymentHeader,
} from '../src/core/x402';
import mainnetProofs from '../src/data/mainnet_proofs.json';

export interface Env {
  ASSETS: Fetcher;
  NULL_AI_GATEWAY?: Fetcher;
  GATEWAY_TOKEN?: string;
  PAYTO_ADDRESS?: string;
  CELO_RPC_URL?: string;
  X402_FACILITATOR_URL?: string;
  PUBLIC_APP_URL?: string;
}

const ALLOWED_ORIGINS = new Set<string>([
  'https://pesopulse.admin-null0.workers.dev',
  'http://localhost:5173',
  'http://127.0.0.1:8787',
]);

const QuoteRequestSchema = z
  .object({
    agentAddress: z.string().regex(/^0x[0-9a-fA-F]{40}$/, 'Valid EVM address required'),
    fromAsset: z.enum(['USDT', 'USDC']).default('USDT'),
    toAsset: z
      .enum(['wMXN', 'wBRL', 'wCOP', 'wARS', 'COPm', 'cNGN', 'IDRX'])
      .default('wMXN'),
    amountUsd: z.number().finite().min(1).max(1_000_000).default(250),
  })
  .strict();

const AiBriefSchema = z
  .object({
    fromAsset: z.enum(['USDT', 'USDC']).default('USDT'),
    toAsset: z
      .enum(['wMXN', 'wBRL', 'wCOP', 'wARS', 'COPm', 'cNGN', 'IDRX'])
      .default('wMXN'),
    amountUsd: z.number().finite().min(1).max(1_000_000).default(250),
    agentTier: z
      .enum(['self_verified', 'erc8004_registered', 'unverified'])
      .default('unverified'),
  })
  .strict();

// Worker-local replay protection for on-chain payment tx hashes + sliding-window rate limiter
const usedTxHashes = new Set<string>();
const rateWindows = new Map<string, { count: number; windowStart: number }>();

function checkRateLimit(key: string, maxRequests: number, windowMs = 60_000): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  if (rateWindows.size > 2_000) {
    for (const [k, v] of rateWindows) {
      if (now - v.windowStart > windowMs) rateWindows.delete(k);
    }
  }
  const entry = rateWindows.get(key);
  if (!entry || now - entry.windowStart >= windowMs) {
    rateWindows.set(key, { count: 1, windowStart: now });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - entry.windowStart)) / 1000));
    return { allowed: false, retryAfterSec };
  }
  entry.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

function resolvePayTo(env: Env): `0x${string}` {
  const candidate = env.PAYTO_ADDRESS?.trim() ?? DEFAULT_PAYTO_ADDRESS;
  return isEvmAddress(candidate) ? candidate : DEFAULT_PAYTO_ADDRESS;
}

function buildSecurityHeaders(request: Request, extra: Record<string, string> = {}): Headers {
  const headers = new Headers({
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com 'unsafe-inline'; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://forno.celo.org; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    Vary: 'Origin',
    ...extra,
  });

  const origin = request.headers.get('Origin');
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    headers.set(
      'Access-Control-Allow-Headers',
      'Content-Type, X-PAYMENT, PAYMENT-SIGNATURE',
    );
    headers.set(
      'Access-Control-Expose-Headers',
      'PAYMENT-REQUIRED, X-Agent-Tier, X-Spread-Bps, Retry-After',
    );
  }
  return headers;
}

function jsonResponse(
  request: Request,
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  const headers = buildSecurityHeaders(request, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  return new Response(JSON.stringify(body), { status, headers });
}

async function generateNullAiCorridorBrief(
  env: Env,
  gatewayToken: string,
  fromSymbol: SettlementSymbol,
  toSymbol: CorridorSymbol,
  amountUsd: number,
  midRate: number,
  spreadBps: number,
  tier: string,
): Promise<{ ok: true; model: string; advisory: string } | { ok: false; status: number; reason: string }> {
  const url = new URL(NULL_AI_GATEWAY_URL);
  if (!ALLOWED_OUTBOUND_HOSTS.has(url.hostname)) {
    return { ok: false, status: 500, reason: 'Blocked AI gateway host' };
  }

  const corridorSpec = CORRIDOR_ASSETS[toSymbol];
  const prompt = [
    `Analyze a real Celo Mainnet FX settlement on Textile FX LimitOrderReactor (${CONTRACTS.limitOrderReactor}).`,
    `Corridor: ${amountUsd} ${fromSymbol} -> ${toSymbol} (${corridorSpec.region}, contract ${corridorSpec.address}, method ${corridorSpec.settlementMethod}).`,
    `Live USD/${corridorSpec.fiatCode} mid-market rate: ${midRate}. Caller identity tier: ${tier}. Applied spread: ${spreadBps} bps.`,
    `Give a crisp 3-bullet institutional treasury execution note (settlement rail, slippage/gas note under CIP-64, and Self Agent ID tier benefit) in <= 65 words. Plain text only.`,
  ].join(' ');

  const gwRequest = new Request(NULL_AI_GATEWAY_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${gatewayToken}`,
      'Content-Type': 'application/json',
      'User-Agent': 'pesopulse-worker/1.0',
      'x-null-fallback': 'true',
      'x-null-route': 'triage',
    },
    body: JSON.stringify({
      model: 'cloudflare:@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      max_tokens: 180,
      temperature: 0.2,
      messages: [
        {
          role: 'system',
          content: 'You are an institutional Celo FX corridor execution analyst. Be factual, concise, and cite only supplied numbers.',
        },
        { role: 'user', content: prompt },
      ],
    }),
  });

  const res = env.NULL_AI_GATEWAY ? await env.NULL_AI_GATEWAY.fetch(gwRequest) : await fetch(gwRequest);

  if (!res.ok) {
    return { ok: false, status: res.status, reason: `Null AI Gateway returned HTTP ${res.status}` };
  }

  const data = (await res.json()) as {
    model?: string;
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) {
    return { ok: false, status: 502, reason: 'Null AI Gateway returned empty content' };
  }
  return {
    ok: true,
    model: data.model ?? 'cloudflare:@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    advisory: content,
  };
}

async function handleQuoteFlow(
  request: Request,
  env: Env,
  institutionalOnly: boolean,
): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonResponse(request, { error: 'INVALID_JSON', message: 'Request body must be valid JSON' }, 400);
  }

  const parsed = QuoteRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      request,
      { error: 'VALIDATION_ERROR', issues: parsed.error.issues.map((i) => i.message) },
      400,
    );
  }

  const { agentAddress, fromAsset, toAsset, amountUsd } = parsed.data;
  const rpcUrl = env.CELO_RPC_URL ?? CELO_RPC_URL;
  const facilitatorUrl = env.X402_FACILITATOR_URL ?? X402_FACILITATOR_URL;
  const payTo = resolvePayTo(env);

  const trust = await getAgentTrustProfile(agentAddress as `0x${string}`, rpcUrl);
  const clientIp = request.headers.get('CF-Connecting-IP') ?? 'local';
  const rl = checkRateLimit(`${clientIp}:${agentAddress.toLowerCase()}`, trust.rateLimitPerMin);
  if (!rl.allowed) {
    return jsonResponse(
      request,
      {
        error: 'RATE_LIMITED',
        tier: trust.tier,
        limitPerMin: trust.rateLimitPerMin,
        message: 'Upgrade to Self Agent ID on Celo Mainnet for 60 req/min quota.',
      },
      429,
      { 'Retry-After': String(rl.retryAfterSec) },
    );
  }

  if (institutionalOnly && trust.selfAgentBalance === 0) {
    return jsonResponse(
      request,
      {
        error: 'SELF_AGENT_ID_REQUIRED',
        message: 'This institutional corridor desk requires a verified soulbound Self Agent ID on Celo Mainnet.',
        registryContract: CONTRACTS.selfAgentRegistry,
        trustProfile: trust,
      },
      403,
      {
        'X-Agent-Tier': trust.tier,
        'X-Spread-Bps': String(trust.spreadBps),
      },
    );
  }

  const requirements = buildX402Requirements(
    request.url,
    `PesoPulse ${fromAsset}->${toAsset} executable corridor quote (${trust.spreadBps} bps tier)`,
    payTo,
    trust,
    fromAsset,
  );

  const paymentHeader =
    request.headers.get('PAYMENT-SIGNATURE') ?? request.headers.get('X-PAYMENT');

  if (!paymentHeader) {
    return jsonResponse(request, requirements, 402, {
      'PAYMENT-REQUIRED': encodePaymentRequiredHeader(requirements),
      'X-Agent-Tier': trust.tier,
      'X-Spread-Bps': String(trust.spreadBps),
    });
  }

  const verification = await verifyX402PaymentHeader(paymentHeader, requirements, usedTxHashes, {
    rpcUrl,
    facilitatorUrl,
  });

  if (!verification.paid) {
    return jsonResponse(
      request,
      {
        ...requirements,
        paymentVerificationFailed: true,
        reason: verification.reason ?? 'Payment verification failed',
      },
      402,
      {
        'PAYMENT-REQUIRED': encodePaymentRequiredHeader(requirements),
        'X-Agent-Tier': trust.tier,
        'X-Spread-Bps': String(trust.spreadBps),
      },
    );
  }

  const fx = await fetchLiveFxRates();
  const quote = computeExecutableQuote(fromAsset, toAsset, amountUsd, fx, trust);

  let aiAdvisory: { model: string; note: string } | null = null;
  if (env.GATEWAY_TOKEN?.trim()) {
    const ai = await generateNullAiCorridorBrief(
      env,
      env.GATEWAY_TOKEN.trim(),
      fromAsset,
      toAsset,
      amountUsd,
      quote.midMarketRate,
      quote.appliedSpreadBps,
      trust.tier,
    );
    if (ai.ok) {
      aiAdvisory = { model: ai.model, note: ai.advisory };
    }
  }

  return jsonResponse(
    request,
    {
      settled: true,
      verification,
      trustProfile: trust,
      quote,
      aiAdvisory,
    },
    200,
    {
      'X-Agent-Tier': trust.tier,
      'X-Spread-Bps': String(trust.spreadBps),
    },
  );
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildSecurityHeaders(request) });
    }

    if (url.pathname === '/.well-known/agent-card.json' && request.method === 'GET') {
      const baseUrl = env.PUBLIC_APP_URL ?? 'https://pesopulse.admin-null0.workers.dev';
      const payTo = resolvePayTo(env);
      return jsonResponse(request, {
        name: 'PesoPulse FX Corridor Desk',
        description:
          'LatAm & Emerging-Market Stablecoin FX Corridor Desk + Self-Verified x402 Payment Gateway on Celo Mainnet.',
        version: '1.0.0',
        url: baseUrl,
        icon: `${baseUrl}/logo.png`,
        network: CELO_CAIP2,
        chainId: CELO_CHAIN_ID,
        payTo,
        erc8021Attribution: {
          schema: 0,
          codes: DEFAULT_BUILDER_CODES,
        },
        registries: {
          erc8004Identity: CONTRACTS.erc8004Identity,
          selfAgentId: CONTRACTS.selfAgentRegistry,
          textileFxReactor: CONTRACTS.limitOrderReactor,
        },
        x402: {
          version: 2,
          facilitator: env.X402_FACILITATOR_URL ?? X402_FACILITATOR_URL,
          endpoints: [
            `${baseUrl}/api/corridors/quote`,
            `${baseUrl}/api/corridors/institutional-quote`,
          ],
          tiers: {
            self_verified: { quoteFeeUsd: '0.01', spreadBps: 8, rateLimitPerMin: 60 },
            erc8004_registered: { quoteFeeUsd: '0.02', spreadBps: 22, rateLimitPerMin: 20 },
            unverified: { quoteFeeUsd: '0.05', spreadBps: 45, rateLimitPerMin: 5 },
          },
        },
        corridors: Object.keys(CORRIDOR_ASSETS).map((symbol) => `USDT->${symbol}`),
        erc8004Registration: mainnetProofs.erc8004AgentId
          ? { agentId: mainnetProofs.erc8004AgentId, txHash: mainnetProofs.erc8004TxHash }
          : null,
      });
    }

    if (url.pathname === '/api/health' && request.method === 'GET') {
      const rpcUrl = env.CELO_RPC_URL ?? CELO_RPC_URL;
      const facilitatorUrl = env.X402_FACILITATOR_URL ?? X402_FACILITATOR_URL;
      const [blockNumber, contracts, facRes] = await Promise.all([
        getCeloBlockNumber(rpcUrl),
        inspectCoreContracts(rpcUrl),
        fetch(`${facilitatorUrl}/health`, { headers: { 'User-Agent': 'pesopulse-worker/1.0' } }),
      ]);
      const facJson = facRes.ok ? await facRes.json() : { status: 'degraded', httpStatus: facRes.status };
      return jsonResponse(request, {
        status: 'ok',
        network: 'celo-mainnet',
        chainId: CELO_CHAIN_ID,
        blockNumber,
        payTo: resolvePayTo(env),
        x402Facilitator: facJson,
        aiGatewayConfigured: Boolean(env.GATEWAY_TOKEN?.trim()),
        contracts,
        timestampIso: new Date().toISOString(),
      });
    }

    if (url.pathname === '/api/corridors' && request.method === 'GET') {
      const facilitatorUrl = env.X402_FACILITATOR_URL ?? X402_FACILITATOR_URL;
      const [fx, supRes] = await Promise.all([
        fetchLiveFxRates(),
        fetch(`${facilitatorUrl}/supported`, { headers: { 'User-Agent': 'pesopulse-worker/1.0' } }),
      ]);
      const supportedJson = supRes.ok
        ? ((await supRes.json()) as {
            kinds?: Array<{ extra?: { supportedAssets?: Array<{ symbol: string; asset: string; assetTransferMethod: string }> } }>;
          })
        : null;
      const x402Assets = supportedJson?.kinds?.[0]?.extra?.supportedAssets ?? [];

      return jsonResponse(request, {
        chainId: CELO_CHAIN_ID,
        fxUpdatedAtUtc: fx.updatedAtUtc,
        settlementAssets: Object.values(SETTLEMENT_ASSETS),
        corridors: buildCorridorMatrix(fx, 'USDT'),
        x402SupportedAssetsCount: x402Assets.length,
        x402SupportedAssets: x402Assets,
      });
    }

    if (url.pathname.startsWith('/api/agent/') && request.method === 'GET') {
      const address = url.pathname.slice('/api/agent/'.length);
      if (!isEvmAddress(address)) {
        return jsonResponse(request, { error: 'INVALID_ADDRESS', message: 'Expected 0x + 40 hex address' }, 400);
      }
      const profile = await getAgentTrustProfile(address, env.CELO_RPC_URL ?? CELO_RPC_URL);
      return jsonResponse(request, profile);
    }

    if (url.pathname === '/api/corridors/quote' && request.method === 'POST') {
      return handleQuoteFlow(request, env, false);
    }

    if (url.pathname === '/api/corridors/institutional-quote' && request.method === 'POST') {
      return handleQuoteFlow(request, env, true);
    }

    if (url.pathname === '/api/ai/corridor-brief' && request.method === 'POST') {
      const gatewayToken = env.GATEWAY_TOKEN?.trim();
      if (!gatewayToken) {
        return jsonResponse(
          request,
          { error: 'AI_GATEWAY_UNCONFIGURED', message: 'Null AI Gateway token is not configured on this Worker.' },
          503,
        );
      }
      const clientIp = request.headers.get('CF-Connecting-IP') ?? 'local';
      const rl = checkRateLimit(`ai:${clientIp}`, 12);
      if (!rl.allowed) {
        return jsonResponse(request, { error: 'RATE_LIMITED' }, 429, { 'Retry-After': String(rl.retryAfterSec) });
      }

      let rawBody: unknown;
      try {
        rawBody = await request.json();
      } catch {
        return jsonResponse(request, { error: 'INVALID_JSON' }, 400);
      }
      const parsed = AiBriefSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonResponse(request, { error: 'VALIDATION_ERROR', issues: parsed.error.issues }, 400);
      }

      const fx = await fetchLiveFxRates();
      const spec = CORRIDOR_ASSETS[parsed.data.toAsset];
      const spreadBps =
        parsed.data.agentTier === 'self_verified'
          ? 8
          : parsed.data.agentTier === 'erc8004_registered'
            ? 22
            : 45;
      const ai = await generateNullAiCorridorBrief(
        env,
        gatewayToken,
        parsed.data.fromAsset,
        parsed.data.toAsset,
        parsed.data.amountUsd,
        fx.rates[spec.fiatCode],
        spreadBps,
        parsed.data.agentTier,
      );
      if (!ai.ok) {
        return jsonResponse(request, { error: 'AI_GATEWAY_ERROR', message: ai.reason }, ai.status);
      }
      return jsonResponse(request, {
        provider: 'null-ai-gateway',
        model: ai.model,
        corridor: `${parsed.data.fromAsset}->${parsed.data.toAsset}`,
        midRatePerUsd: fx.rates[spec.fiatCode],
        spreadBps,
        advisory: ai.advisory,
        generatedAtIso: new Date().toISOString(),
      });
    }

    if (url.pathname === '/api/proofs' && request.method === 'GET') {
      return jsonResponse(request, mainnetProofs);
    }

    if (url.pathname.startsWith('/api/')) {
      return jsonResponse(request, { error: 'NOT_FOUND' }, 404);
    }

    return env.ASSETS.fetch(request);
  },
};
