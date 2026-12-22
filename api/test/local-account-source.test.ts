import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db.js';
import { LocalAccountSource, importAccounts, parseAccountsCsv } from '../src/modules/access/local-account-source.js';
import { TEST_PASSWORD, testDb } from './helpers.js';

describe('parseAccountsCsv', () => {
  const csv = 'ref,display_name,role,password_hash\n6512345678,สมชาย ใจดี,student,scrypt$aa$bb\n\nT001,อ.ทดสอบ,organizer,scrypt$cc$dd\n';

  it('reads every row after the header', () => {
    expect(parseAccountsCsv(csv)).toEqual([
      { ref: '6512345678', displayName: 'สมชาย ใจดี', role: 'student', passwordHash: 'scrypt$aa$bb' },
      { ref: 'T001', displayName: 'อ.ทดสอบ', role: 'organizer', passwordHash: 'scrypt$cc$dd' },
    ]);
  });

  it('accepts Windows line endings', () => {
    expect(parseAccountsCsv(csv.replaceAll('\n', '\r\n'))).toHaveLength(2);
  });

  it('rejects a row with an unknown role and names the line', () => {
    expect(() => parseAccountsCsv('ref,display_name,role,password_hash\nX1,คนหนึ่ง,admin,abc\n')).toThrow(/line 2/);
  });
});

describe('LocalAccountSource', () => {
  let db: Db;
  beforeAll(async () => { db = await testDb(); });
  afterAll(() => db.end());

  it('returns the account when the password matches', async () => {
    expect(await new LocalAccountSource(db).verify('6512345678', TEST_PASSWORD)).toEqual({
      ref: '6512345678', displayName: 'สมชาย ใจดี', role: 'student',
    });
  });

  it('returns null for a wrong password or an unknown ref', async () => {
    const source = new LocalAccountSource(db);
    expect(await source.verify('6512345678', 'wrong')).toBeNull();
    expect(await source.verify('nobody', TEST_PASSWORD)).toBeNull();
  });

  it('imports nothing when one row of the batch fails', async () => {
    const rows = [
      { ref: 'NEW1', displayName: 'ใหม่', role: 'student' as const, passwordHash: 'x' },
      { ref: 'NEW2', displayName: 'ใหม่', role: 'admin' as never, passwordHash: 'x' },
    ];
    await expect(importAccounts(db, rows)).rejects.toThrow();
    expect((await db.query("SELECT 1 FROM accounts WHERE ref = 'NEW1'")).rowCount).toBe(0);
  });
});
