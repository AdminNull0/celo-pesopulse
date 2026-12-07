import { describe, expect, it } from 'vitest';
import {
  ERC8021_MARKER,
  appendErc8021Suffix,
  decodeErc8021Suffix,
  encodeErc8021Suffix,
} from '../src/core/erc8021';

describe('ERC-8021 Schema 0 calldata attribution', () => {
  it('matches the canonical ox/erc8021 test vector and celo_f33982a77520 vector', () => {
    expect(encodeErc8021Suffix(['baseapp'])).toBe(
      '0x62617365617070070080218021802180218021802180218021',
    );
    expect(encodeErc8021Suffix(['celo_f33982a77520'])).toBe(
      '0x63656c6f5f663333393832613737353230110080218021802180218021802180218021',
    );
  });

  it('appends suffix onto calldata and decodes codes losslessly backwards', () => {
    const baseCalldata = '0x3660785a000000000000000000000000337e7456b420bd3481e7fa61fa9850343d610d34' as const;
    const tagged = appendErc8021Suffix(baseCalldata, ['celo_f33982a77520']);
    expect(tagged.startsWith(baseCalldata)).toBe(true);

    const decoded = decodeErc8021Suffix(tagged);
    expect(decoded.present).toBe(true);
    expect(decoded.schemaId).toBe('00');
    expect(decoded.codes).toEqual(['celo_f33982a77520']);
  });

  it('returns present=false when marker is missing', () => {
    const decoded = decodeErc8021Suffix('0xa9059cbb000000000000000000000000');
    expect(decoded.present).toBe(false);
    expect(decoded.codes).toEqual([]);
  });
});
