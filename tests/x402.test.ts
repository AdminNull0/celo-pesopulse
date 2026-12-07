import { describe, expect, it } from 'vitest';
import { deriveTierPolicy } from '../src/core/celoRpc';
import {
  buildX402Requirements,
  encodePaymentRequiredHeader,
  verifyX402PaymentHeader,
} from '../src/core/x402';
import { DEFAULT_PAYTO_ADDRESS } from '../src/core/constants';

describe('x402 Policy & Fail-Closed Payment Verification', () => {
  it('differentiates fees, spreads, and institutional gate across Self vs ERC-8004 vs unverified', () => {
    const selfTier = deriveTierPolicy(1, 1);
    expect(selfTier.tier).toBe('self_verified');
    expect(selfTier.spreadBps).toBe(8);
    expect(selfTier.quoteFeeUsdtRaw).toBe('10000');
    expect(selfTier.institutionalAllowed).toBe(true);

    const regTier = deriveTierPolicy(0, 1);
    expect(regTier.tier).toBe('erc8004_registered');
    expect(regTier.spreadBps).toBe(22);
    expect(regTier.quoteFeeUsdtRaw).toBe('20000');
    expect(regTier.institutionalAllowed).toBe(false);

    const botTier = deriveTierPolicy(0, 0);
    expect(botTier.tier).toBe('unverified');
    expect(botTier.spreadBps).toBe(45);
    expect(botTier.quoteFeeUsdtRaw).toBe('50000');
    expect(botTier.institutionalAllowed).toBe(false);
  });

  it('builds valid x402 v2 requirements and base64 header', () => {
    const profile = {
      address: DEFAULT_PAYTO_ADDRESS,
      selfAgentBalance: 1,
      erc8004Balance: 1,
      usdtBalanceRaw: '1000000',
      usdcBalanceRaw: '0',
      celoBalanceWei: '1000000000000000000',
      checkedAtBlock: 52000000,
      ...deriveTierPolicy(1, 1),
    };
    const req = buildX402Requirements(
      'https://pesopulse.admin-null0.workers.dev/api/corridors/quote',
      'USDT->wMXN quote',
      DEFAULT_PAYTO_ADDRESS,
      profile,
      'USDT',
    );
    const b64 = encodePaymentRequiredHeader(req);
    const decoded = JSON.parse(atob(b64));
    expect(decoded.x402Version).toBe(2);
    expect(decoded.accepts[0].network).toBe('eip155:42220');
    expect(decoded.accepts[0].amount).toBe('10000');
  });

  it('fails closed on replayed or malformed payment proof headers', async () => {
    const profile = {
      address: DEFAULT_PAYTO_ADDRESS,
      selfAgentBalance: 0,
      erc8004Balance: 0,
      usdtBalanceRaw: '0',
      usdcBalanceRaw: '0',
      celoBalanceWei: '0',
      checkedAtBlock: 1,
      ...deriveTierPolicy(0, 0),
    };
    const req = buildX402Requirements(
      'https://pesopulse.admin-null0.workers.dev/api/corridors/quote',
      'quote',
      DEFAULT_PAYTO_ADDRESS,
      profile,
    );
    const used = new Set<string>(['0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa']);
    const replay = await verifyX402PaymentHeader(
      JSON.stringify({
        type: 'celo_tx',
        txHash: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      }),
      req,
      used,
    );
    expect(replay.paid).toBe(false);
    expect(replay.reason).toContain('replay');

    const badJson = await verifyX402PaymentHeader('not-valid-base64-or-json', req, used);
    expect(badJson.paid).toBe(false);
  });
});
