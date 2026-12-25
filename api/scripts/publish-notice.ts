// Usage: npm run publish-notice -- <version> <effective date YYYY-MM-DD> <file.md>
// Makes a new privacy notice current; every user has to acknowledge it (DR-07). Fill in the data owner and contact first (TBD-06).
import { readFileSync } from 'node:fs';
import { createDb, migrate } from '../src/db.js';
import { publishNotice } from '../src/modules/access/privacy.repository.js';
import { isDate } from '../src/thai-time.js';

const [version, effectiveDate, file] = process.argv.slice(2);
if (!version || !file || !isDate(effectiveDate ?? '')) {
  console.error('usage: npm run publish-notice -- <version> <YYYY-MM-DD> <file.md>');
  process.exit(1);
}
const db = createDb(process.env.DATABASE_URL!);
await migrate(db);
await publishNotice(db, { version, effectiveDate, content: readFileSync(file, 'utf8') });
console.log(`privacy notice ${version} is now current`);
await db.end();
