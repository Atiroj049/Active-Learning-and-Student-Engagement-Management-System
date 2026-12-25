// Usage: npm run grant-import -- <organizer ref> [off]   → may this organizer import reference data (until TBD-01 is settled)
import { createDb, migrate } from '../src/db.js';

const [ref, off] = process.argv.slice(2);
if (!ref || (off && off !== 'off')) {
  console.error('usage: npm run grant-import -- <organizer ref> [off]');
  process.exit(1);
}
const db = createDb(process.env.DATABASE_URL!);
await migrate(db);
const { rowCount } = await db.query(`UPDATE accounts SET can_import = $2 WHERE ref = $1 AND role = 'organizer'`, [ref, !off]);
console.log(rowCount ? `${ref}: import right ${off ? 'removed' : 'granted'}` : `no organizer account ${ref}`);
await db.end();
if (!rowCount) process.exit(1);
