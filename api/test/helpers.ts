import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createDb, migrate, type Db } from '../src/db.js';
import { hashPassword } from '../src/modules/access/password.js';
import { importAccounts } from '../src/modules/access/local-account-source.js';

export const TEST_PASSWORD = 'pass1234';
export const testFiles = { filesDir: mkdtempSync(path.join(tmpdir(), 'p5-files-')), evidenceMaxBytes: 20 * 1024 * 1024 };
let db: Db | undefined;

// Fresh, migrated test database with a few known accounts. Tests run one file at a time (vitest.config.ts).
export async function testDb(): Promise<Db> {
  db ??= createDb(process.env.TEST_DATABASE_URL ?? 'postgres://se_p5_app:p5dev@localhost:5432/se_p5_test');
  await migrate(db);
  await db.query('TRUNCATE accounts, activities CASCADE');
  const passwordHash = hashPassword(TEST_PASSWORD);
  await importAccounts(db, [
    { ref: '6512345678', displayName: 'สมชาย ใจดี', role: 'student', passwordHash },
    { ref: '6512345679', displayName: 'สมหญิง ขยัน', role: 'student', passwordHash },
    { ref: 'T001', displayName: 'อ.ผู้จัด หนึ่ง', role: 'organizer', passwordHash },
    { ref: 'T002', displayName: 'อ.ผู้จัด สอง', role: 'organizer', passwordHash },
    { ref: 'R001', displayName: 'ผู้บันทึก หนึ่ง', role: 'recorder', passwordHash },
    { ref: 'R002', displayName: 'ผู้บันทึก สอง', role: 'recorder', passwordHash },
  ]);
  return db;
}
