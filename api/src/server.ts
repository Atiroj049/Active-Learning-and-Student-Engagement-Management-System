import path from 'node:path';
import { FileTrash } from './file-trash.js';
import { createApp } from './app.js';
import { createDb, migrate } from './db.js';
import type { AccountSource } from './modules/access/account-source.js';
import { LocalAccountSource } from './modules/access/local-account-source.js';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`missing env ${name} (see .env.example)`);
  return value;
}

const jwtSecret = required('JWT_SECRET');
if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');

const db = createDb(required('DATABASE_URL'));
const applied = await migrate(db);
if (applied.length) console.log(`migrations applied: ${applied.join(', ')}`);

const kind = process.env.ACCOUNT_SOURCE ?? 'local';
// ExternalAccountSource comes when the advisor's account system is ready (TBD-01).
if (kind !== 'local') throw new Error(`ACCOUNT_SOURCE=${kind} is not supported yet; use local`);
const accountSource: AccountSource = new LocalAccountSource(db);

// A number above 0, or the fallback when the line is missing or empty
function positive<T>(name: string, fallback: T): number | T {
  const raw = process.env[name];
  if (!raw) return fallback;
  if (!(Number(raw) > 0)) throw new Error(`${name} must be a number above 0`);
  return Number(raw);
}

const filesDir = required('FILES_DIR');
const retentionDays = positive('RETENTION_DAYS', undefined);
if (retentionDays !== undefined && !Number.isInteger(retentionDays)) throw new Error('RETENTION_DAYS must be a whole number');
const partnerUrl = process.env.P1P2_API_BASE_URL?.replace(/\/+$/, '');

await new FileTrash(db, path.resolve(filesDir, 'private')).empty(); // files left over from an earlier run

const port = Number(process.env.PORT ?? 3005);
createApp({
  db, accountSource, jwtSecret, webOrigin: required('WEB_ORIGIN'), filesDir,
  evidenceMaxBytes: positive('EVIDENCE_MAX_MB', 20) * 1024 * 1024, posterMaxBytes: positive('POSTER_MAX_MB', 5) * 1024 * 1024, retentionDays, // CR-18, CR-23
  p1p2: partnerUrl ? { baseUrl: partnerUrl, apiKey: required('P1P2_API_KEY') } : undefined,
  eticket: process.env.ENABLE_ETICKET === 'true',
})
  .listen(port, () => console.log(`P5 API on http://localhost:${port}`));
