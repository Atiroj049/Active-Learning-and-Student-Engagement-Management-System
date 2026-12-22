// Usage: npm run import-accounts -- <file.csv>   (columns: ref,display_name,role,password_hash)
import { readFileSync } from 'node:fs';
import { createDb, migrate } from '../src/db.js';
import { importAccounts, parseAccountsCsv } from '../src/modules/access/local-account-source.js';

const file = process.argv[2];
if (!file || !process.env.DATABASE_URL) {
  console.error('usage: npm run import-accounts -- <file.csv>  (DATABASE_URL from .env)');
  process.exit(1);
}
const db = createDb(process.env.DATABASE_URL);
await migrate(db);
const rows = parseAccountsCsv(readFileSync(file, 'utf8'));
await importAccounts(db, rows);
console.log(`imported ${rows.length} accounts`);
await db.end();
