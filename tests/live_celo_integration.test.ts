import { describe, expect, it } from 'vitest';
import {
  getAgentTrustProfile,
  inspectCoreContracts,
} from '../src/core/celoRpc';
import { SAMPLE_MAINNET_AGENTS } from '../src/core/constants';

describe('Live Celo Mainnet Read-Only Integration', () => {
  it('verifies ERC-8004, SelfAgentRegistry, LimitOrderReactor, and Permit2 are deployed on Celo Mainnet', async () => {
    const contracts = await inspectCoreContracts();
    expect(contracts).toHaveLength(4);
    for (const c of contracts) {
      expect(c.deployed).toBe(true);
      expect(c.codeBytes).toBeGreaterThan(0);
    }
  });

  it('resolves live SelfAgentRegistry, ERC-8004, and unverified tiers on Celo Mainnet', async () => {
    const selfAgent = await getAgentTrustProfile(SAMPLE_MAINNET_AGENTS.selfVerified);
    expect(selfAgent.selfAgentBalance).toBeGreaterThanOrEqual(1);
    expect(selfAgent.tier).toBe('self_verified');
    expect(selfAgent.spreadBps).toBe(8);

    const erc8004Agent = await getAgentTrustProfile(SAMPLE_MAINNET_AGENTS.erc8004Only);
    expect(erc8004Agent.erc8004Balance).toBeGreaterThanOrEqual(1);
    expect(['erc8004_registered', 'self_verified']).toContain(erc8004Agent.tier);

    const freshAddr = await getAgentTrustProfile('0x0000000000000000000000000000000000000123');
    expect(freshAddr.selfAgentBalance).toBe(0);
    expect(freshAddr.erc8004Balance).toBe(0);
    expect(freshAddr.tier).toBe('unverified');
    expect(freshAddr.spreadBps).toBe(45);
  });
});
