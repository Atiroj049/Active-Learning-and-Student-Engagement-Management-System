import { createHash, randomBytes } from 'node:crypto';
import type { Db } from '../../db.js';
import { HttpError } from '../../http-error.js';

export type Partner = { partner: string; scopes: string[] };
export const SCOPES = ['imports:preview:IF01', 'imports:preview:IF09', 'exports:read:activity_evidence'];

const digest = (key: string) => createHash('sha256').update(key).digest('hex'); // the key is 256 random bits, so a plain hash is enough

export class ApiKeys {
  constructor(private db: Db) {}

  // The key itself is shown once and never stored (P5-CFR01.05)
  async create(partner: string, scopes: string[]): Promise<string> {
    const key = `p5_${randomBytes(32).toString('base64url')}`;
    await this.db.query('INSERT INTO api_keys (partner, digest, scopes) VALUES ($1, $2, $3)', [partner, digest(key), scopes]);
    return key;
  }

  async verify(key: string): Promise<Partner> {
    const { rows } = await this.db.query('SELECT partner, scopes FROM api_keys WHERE digest = $1 AND revoked_at IS NULL', [digest(key)]);
    if (!rows[0]) throw new HttpError(401, 'API Key ไม่ถูกต้อง', undefined, 'API_KEY_INVALID');
    return rows[0];
  }
}

export function mustHaveScope(p: Partner, scope: string) {
  if (!p.scopes.includes(scope)) throw new HttpError(403, `API Key นี้ไม่มี scope ${scope}`, undefined, 'API_KEY_SCOPE');
}
