import { DEFAULT_BUILDER_CODES } from './constants';

export const ERC8021_MARKER = '80218021802180218021802180218021' as const;
export const ERC8021_SCHEMA_CANONICAL = '00' as const;

export interface DecodedErc8021 {
  present: boolean;
  schemaId: string | null;
  codes: string[];
  rawSuffix: string | null;
}

const CODE_REGEX = /^[a-zA-Z0-9_-]{1,32}$/;

/**
 * Encode an ERC-8021 Schema 0 calldata suffix:
 * [codesLength: 1 byte][utf8 comma-joined codes][schemaId: 0x00][ercMarker: 16 bytes]
 */
export function encodeErc8021Suffix(
  codes: readonly string[] = DEFAULT_BUILDER_CODES,
): `0x${string}` {
  if (codes.length === 0) {
    throw new Error('At least one ERC-8021 attribution code is required');
  }
  for (const c of codes) {
    if (!CODE_REGEX.test(c)) {
      throw new Error(`Invalid ERC-8021 builder code: ${c}`);
    }
  }
  const joined = codes.join(',');
  const bytes = new TextEncoder().encode(joined);
  if (bytes.length === 0 || bytes.length > 255) {
    throw new Error('ERC-8021 codes payload must be 1..255 bytes');
  }
  const lenHex = bytes.length.toString(16).padStart(2, '0');
  const payloadHex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `0x${lenHex}${payloadHex}${ERC8021_SCHEMA_CANONICAL}${ERC8021_MARKER}`;
}

/**
 * Append an ERC-8021 Schema 0 suffix cleanly onto existing transaction calldata.
 */
export function appendErc8021Suffix(
  calldata: `0x${string}`,
  codes: readonly string[] = DEFAULT_BUILDER_CODES,
): `0x${string}` {
  if (!/^0x([0-9a-fA-F]{2})*$/.test(calldata)) {
    throw new Error('Invalid hex calldata');
  }
  const suffix = encodeErc8021Suffix(codes).slice(2);
  return `${calldata}${suffix}` as `0x${string}`;
}

/**
 * Parse trailing ERC-8021 Schema 0 marker & attribution codes backwards from calldata.
 */
export function decodeErc8021Suffix(calldata: string): DecodedErc8021 {
  const clean = calldata.startsWith('0x') ? calldata.slice(2).toLowerCase() : calldata.toLowerCase();
  // Minimum Schema 0 size: 1B len + 1B code + 1B schema + 16B marker = 19 bytes = 38 hex chars
  if (clean.length < 38 || !clean.endsWith(ERC8021_MARKER)) {
    return { present: false, schemaId: null, codes: [], rawSuffix: null };
  }

  const markerStart = clean.length - ERC8021_MARKER.length;
  const schemaHex = clean.slice(markerStart - 2, markerStart);
  if (schemaHex !== ERC8021_SCHEMA_CANONICAL) {
    return {
      present: true,
      schemaId: schemaHex,
      codes: [],
      rawSuffix: `0x${clean.slice(markerStart - 2)}`,
    };
  }

  // Scan backwards for the 1-byte codesLength matching exact byte distance before schemaHex
  for (let len = 1; len <= 255; len++) {
    const payloadChars = len * 2;
    const lenBytePos = markerStart - 2 - payloadChars - 2;
    if (lenBytePos < 0) break;
    const candidateLen = Number.parseInt(clean.slice(lenBytePos, lenBytePos + 2), 16);
    if (candidateLen === len) {
      const payloadHex = clean.slice(lenBytePos + 2, markerStart - 2);
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = Number.parseInt(payloadHex.slice(i * 2, i * 2 + 2), 16);
      }
      const decoded = new TextDecoder().decode(bytes);
      const codes = decoded.split(',').filter(Boolean);
      if (codes.length > 0 && codes.every((c) => CODE_REGEX.test(c))) {
        return {
          present: true,
          schemaId: '00',
          codes,
          rawSuffix: `0x${clean.slice(lenBytePos)}`,
        };
      }
    }
  }

  return { present: true, schemaId: '00', codes: [], rawSuffix: `0x${clean.slice(markerStart - 2)}` };
}
