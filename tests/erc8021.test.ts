import { describe, expect, it } from 'vitest';
import {
  ERC8021_MARKER,
  appendErc8021Suffix,
  decodeErc8021Suffix,
  encodeErc8021Suffix,
} from '../src/core/erc8021';

describe('ERC-8021 Schema 0 calldata attribution', () => {
  it('encodes canonical Schema 0 suffix ending with 16-byte 8021 marker', () => {
    const suffix = encodeErc8021Suffix(['pesopulse', 'celo_aofb']);
    expect(suffix.endsWith(ERC8021_MARKER)).toBe(true);
    expect(suffix.includes('00' + ERC8021_MARKER)).toBe(true);
  });

  it('appends suffix onto calldata and decodes codes losslessly backwards', () => {
    const baseCalldata = '0x3660785a000000000000000000000000337e7456b420bd3481e7fa61fa9850343d610d34' as const;
    const tagged = appendErc8021Suffix(baseCalldata, ['pesopulse', 'celo_aofb']);
    expect(tagged.startsWith(baseCalldata)).toBe(true);

    const decoded = decodeErc8021Suffix(tagged);
    expect(decoded.present).toBe(true);
    expect(decoded.schemaId).toBe('00');
    expect(decoded.codes).toEqual(['pesopulse', 'celo_aofb']);
  });

  it('returns present=false when marker is missing', () => {
    const decoded = decodeErc8021Suffix('0xa9059cbb000000000000000000000000');
    expect(decoded.present).toBe(false);
    expect(decoded.codes).toEqual([]);
  });
});
