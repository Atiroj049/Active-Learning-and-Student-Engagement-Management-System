import type { Db } from '../../db.js';
import { hashPassword, verifyPassword } from './password.js';
import { ROLES, type Account, type AccountSource, type Role } from './account-source.js';

export type AccountRow = Account & { passwordHash: string };

// Checked when the ref is unknown, so a wrong ref takes as long as a wrong password (no ref guessing by timing).
const DUMMY_HASH = hashPassword('dummy');

// Reads accounts imported from CSV into the accounts table (ADR-05, until TBD-01 is settled).
export class LocalAccountSource implements AccountSource {
  constructor(private db: Db) {}

  async verify(ref: string, password: string): Promise<Account | null> {
    const { rows } = await this.db.query(
      'SELECT ref, display_name, role, password_hash FROM accounts WHERE ref = $1', [ref]);
    const row = rows[0];
    if (!verifyPassword(password, row?.password_hash ?? DUMMY_HASH) || !row) return null;
    return { ref: row.ref, displayName: row.display_name, role: row.role };
  }
}

// CSV columns: ref,display_name,role,password_hash (header row required)
export function parseAccountsCsv(csv: string): AccountRow[] {
  const rows: AccountRow[] = [];
  csv.split(/\r?\n/).slice(1).forEach((line, i) => {
    if (!line.trim()) return;
    // shortcut: plain split, no quoted fields; switch to a CSV parser if names may contain commas
    const [ref, displayName, role, passwordHash] = line.split(',').map((s) => s.trim());
    if (!ref || !displayName || !passwordHash || !ROLES.includes(role as Role)) {
      throw new Error(`accounts CSV line ${i + 2}: need ref,display_name,role(${ROLES.join('|')}),password_hash`);
    }
    rows.push({ ref, displayName, role: role as Role, passwordHash });
  });
  return rows;
}

// All rows or none: a bad batch never half-imports.
export async function importAccounts(db: Db, rows: AccountRow[]): Promise<void> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    for (const r of rows) {
      await client.query(
        `INSERT INTO accounts (ref, display_name, role, password_hash) VALUES ($1, $2, $3, $4)
         ON CONFLICT (ref) DO UPDATE SET display_name = $2, role = $3, password_hash = $4, imported_at = now()`,
        [r.ref, r.displayName, r.role, r.passwordHash]);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
