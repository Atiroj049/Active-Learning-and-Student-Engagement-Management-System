// Usage: npm run create-api-key -- <partner> <scope> [scope...]   e.g. P1P2 imports:preview:IF01 exports:read:activity_evidence
// Prints the key once. Only its hash is stored, so a lost key is replaced, not recovered (P5-CFR01.05).
import { createDb, migrate } from '../src/db.js';
import { ApiKeys, SCOPES } from '../src/modules/access/api-key.js';

const [partner, ...scopes] = process.argv.slice(2);
if (!partner || !scopes.length || scopes.some((s) => !SCOPES.includes(s))) {
  console.error(`usage: npm run create-api-key -- <partner> <scope> [scope...]\nscopes: ${SCOPES.join(', ')}`);
  process.exit(1);
}
const db = createDb(process.env.DATABASE_URL!);
await migrate(db);
console.log(`X-API-Key for ${partner} (shown once): ${await new ApiKeys(db).create(partner, scopes)}`);
await db.end();
