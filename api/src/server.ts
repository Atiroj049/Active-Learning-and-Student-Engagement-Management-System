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

const maxMb = Number(process.env.EVIDENCE_MAX_MB ?? 20); // CR-18
if (!(maxMb > 0)) throw new Error('EVIDENCE_MAX_MB must be a number above 0');

const port = Number(process.env.PORT ?? 3005);
createApp({
  db, accountSource, jwtSecret, webOrigin: required('WEB_ORIGIN'), filesDir: required('FILES_DIR'),
  evidenceMaxBytes: maxMb * 1024 * 1024, eticket: process.env.ENABLE_ETICKET === 'true',
})
  .listen(port, () => console.log(`P5 API on http://localhost:${port}`));
