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
 * Encode a canonical ERC-8021 Schema 0 calldata suffix (matching ox/erc8021 Attribution.toDataSuffix):
 * [utf8 comma-joined codes][codesLength: 1 byte][schemaId: 0x00][ercMarker: 16 bytes]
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
  return `0x${payloadHex}${lenHex}${ERC8021_SCHEMA_CANONICAL}${ERC8021_MARKER}`;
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
 * Parse trailing ERC-8021 Schema 0 marker & attribution codes backwards from calldata:
 * backwards order = 16B marker <- 1B schemaId (0x00) <- 1B codesLength <- codesLength ASCII bytes.
 */
export function decodeErc8021Suffix(calldata: string): DecodedErc8021 {
  const clean = calldata.startsWith('0x') ? calldata.slice(2).toLowerCase() : calldata.toLowerCase();
  // Minimum Schema 0 size: 1B code + 1B len + 1B schema + 16B marker = 19 bytes = 38 hex chars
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

  const lenStart = markerStart - 4;
  if (lenStart < 0) {
    return { present: true, schemaId: '00', codes: [], rawSuffix: `0x${clean.slice(markerStart - 2)}` };
  }
  const len = Number.parseInt(clean.slice(lenStart, markerStart - 2), 16);
  const payloadStart = lenStart - len * 2;
  if (len <= 0 || payloadStart < 0) {
    return { present: true, schemaId: '00', codes: [], rawSuffix: `0x${clean.slice(lenStart)}` };
  }

  const payloadHex = clean.slice(payloadStart, lenStart);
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
      rawSuffix: `0x${clean.slice(payloadStart)}`,
    };
  }

  return { present: true, schemaId: '00', codes: [], rawSuffix: `0x${clean.slice(lenStart)}` };
}
