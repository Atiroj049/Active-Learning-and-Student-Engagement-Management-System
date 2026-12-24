import { createHash } from 'node:crypto';

// JSON with sorted keys and no spaces, so the same data always gives the same checksum
export function canonicalJson(value: unknown): string {
  const sorted = (v: unknown): unknown => Array.isArray(v) ? v.map(sorted)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)])) : v;
  return JSON.stringify(sorted(JSON.parse(JSON.stringify(value))));
}

export const checksumOf = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex');
