export const CELO_CHAIN_ID = 42220 as const;
export const CELO_CAIP2 = 'eip155:42220' as const;
export const CELO_RPC_URL = 'https://forno.celo.org' as const;
export const X402_FACILITATOR_URL = 'https://api.x402.celo.org' as const;
export const FX_FEED_URL = 'https://open.er-api.com/v6/latest/USD' as const;
export const NULL_AI_GATEWAY_URL = 'https://null-ai-gateway.admin-null0.workers.dev/v1/chat/completions' as const;
export const DEFAULT_PAYTO_ADDRESS = '0x8EB881BD803c3A629b1835a348D1C8F3E8f1BA4F' as const;
export const DEFAULT_BUILDER_CODES = ['pesopulse', 'celo_aofb'] as const;

export const CONTRACTS = {
  erc8004Identity: '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432',
  selfAgentRegistry: '0xaC3DF9ABf80d0F5c020C06B04Cced27763355944',
  limitOrderReactor: '0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3',
  permit2: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
} as const;

export interface CeloAssetSpec {
  symbol: string;
  name: string;
  fiatCode: 'USD' | 'MXN' | 'BRL' | 'COP' | 'ARS' | 'NGN' | 'IDR';
  region: string;
  address: `0x${string}`;
  decimals: number;
  settlementMethod: 'eip3009' | 'permit2' | 'erc20';
  eip712Name: string;
  eip712Version: string;
}

export const SETTLEMENT_ASSETS: Record<'USDT' | 'USDC', CeloAssetSpec> = {
  USDT: {
    symbol: 'USDT',
    name: 'Tether USD',
    fiatCode: 'USD',
    region: 'Global USD',
    address: '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e',
    decimals: 6,
    settlementMethod: 'eip3009',
    eip712Name: 'Tether USD',
    eip712Version: '1',
  },
  USDC: {
    symbol: 'USDC',
    name: 'USD Coin',
    fiatCode: 'USD',
    region: 'Global USD',
    address: '0xcebA9300f2b948710d2653dD7B07f33A8B32118C',
    decimals: 6,
    settlementMethod: 'eip3009',
    eip712Name: 'USDC',
    eip712Version: '2',
  },
};

export const CORRIDOR_ASSETS = {
  wMXN: {
    symbol: 'wMXN',
    name: 'Peso Mexicano (Ripio / Textile FX)',
    fiatCode: 'MXN',
    region: 'Mexico',
    address: '0x337E7456B420bD3481e7FA61fA9850343d610d34',
    decimals: 18,
    settlementMethod: 'permit2',
    eip712Name: 'Peso Mexicano',
    eip712Version: '1',
  },
  wBRL: {
    symbol: 'wBRL',
    name: 'Real Brasileño (Ripio / Textile FX)',
    fiatCode: 'BRL',
    region: 'Brazil',
    address: '0xD76f5Faf6888e24D9F04Bf92a0c8B921FE4390e0',
    decimals: 18,
    settlementMethod: 'permit2',
    eip712Name: 'Real Brasileño',
    eip712Version: '1',
  },
  wCOP: {
    symbol: 'wCOP',
    name: 'Peso Colombiano (Ripio / Textile FX)',
    fiatCode: 'COP',
    region: 'Colombia',
    address: '0x8a1D45e102e886510e891d2Ec656a708991e2D76',
    decimals: 18,
    settlementMethod: 'permit2',
    eip712Name: 'Peso Colombiano',
    eip712Version: '1',
  },
  wARS: {
    symbol: 'wARS',
    name: 'Peso Argentino (Ripio / Textile FX)',
    fiatCode: 'ARS',
    region: 'Argentina',
    address: '0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D',
    decimals: 18,
    settlementMethod: 'permit2',
    eip712Name: 'Peso Argentino',
    eip712Version: '1',
  },
  COPm: {
    symbol: 'COPm',
    name: 'Mento Colombian Peso (cCOP)',
    fiatCode: 'COP',
    region: 'Colombia',
    address: '0x8A567e2aE79CA692Bd748aB832081C45de4041eA',
    decimals: 18,
    settlementMethod: 'erc20',
    eip712Name: 'Celo Colombian Peso',
    eip712Version: '1',
  },
  cNGN: {
    symbol: 'cNGN',
    name: 'Compliant Naira (Textile FX)',
    fiatCode: 'NGN',
    region: 'Nigeria',
    address: '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f',
    decimals: 6,
    settlementMethod: 'erc20',
    eip712Name: 'cNGN',
    eip712Version: '1',
  },
  IDRX: {
    symbol: 'IDRX',
    name: 'Indonesian Rupiah X (Textile FX)',
    fiatCode: 'IDR',
    region: 'Indonesia',
    address: '0x18Bc5bcC660cf2B9cE3cd51a404aFe1a0cBD3C22',
    decimals: 2,
    settlementMethod: 'permit2',
    eip712Name: 'IDRX',
    eip712Version: '1',
  },
} as const satisfies Record<string, CeloAssetSpec>;

export type SettlementSymbol = keyof typeof SETTLEMENT_ASSETS;
export type CorridorSymbol = keyof typeof CORRIDOR_ASSETS;

export const ALLOWED_OUTBOUND_HOSTS = new Set<string>([
  'forno.celo.org',
  'api.x402.celo.org',
  'open.er-api.com',
  'null-ai-gateway.admin-null0.workers.dev',
]);

// Known real Celo Mainnet sample addresses verified via JSON-RPC ownerOf(1) lookups
export const SAMPLE_MAINNET_AGENTS = {
  selfVerified: '0xc1c860804efda544fe79194d1a37e60b846cedeb',
  erc8004Only: '0x6446ad9821021eeb9f85b8a18b0153d58166d161',
  pesoPulsePayTo: DEFAULT_PAYTO_ADDRESS,
} as const;
