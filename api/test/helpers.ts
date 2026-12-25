import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createDb, migrate, type Db } from '../src/db.js';
import { hashPassword } from '../src/modules/access/password.js';
import { importAccounts, LocalAccountSource } from '../src/modules/access/local-account-source.js';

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
  // The tests are about what comes after the privacy notice; privacy.test.ts covers the notice itself
  await db.query('INSERT INTO privacy_acknowledgements (account_ref, notice_version) SELECT ref, version FROM accounts, privacy_notices WHERE is_current');
  return db;
}

export const ORIGIN = 'http://localhost:5175';
export type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

// The app on the test database, with every test account signed in
export async function testClient(over: Partial<Parameters<typeof createApp>[0]> = {}) {
  const db = await testDb();
  const app = createApp({ db, accountSource: new LocalAccountSource(db), jwtSecret: 'test-secret-at-least-32-characters-long', webOrigin: ORIGIN, ...testFiles, ...over });
  const cookies: Record<string, string[]> = {};
  for (const ref of ['T001', 'T002', 'R001', '6512345678', '6512345679']) {
    const res = await request(app).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ ref, password: TEST_PASSWORD });
    cookies[ref] = res.headers['set-cookie'] as unknown as string[];
  }
  const call = (ref: string, method: Method, url: string, body?: object) =>
    request(app)[method](`/api/v1${url}`).set('Origin', ORIGIN).set('Cookie', cookies[ref]).send(body);
  return { db, app, cookies, call };
}

export const activityBody = (over: object = {}) => ({
  name: 'ค่าย Next.js', goal: 'สร้างเว็บแอปได้', activityType: 'camp', location: 'SE-401', needsApproval: false,
  countsHours: true, hoursCriteriaSource: 'ประกาศ 2567 ข้อ 8', capacity: 40,
  days: [{ day: '2026-12-05', startsAt: '09:00', endsAt: '16:00', maxHours: 6 }, { day: '2026-12-06', startsAt: '09:00', endsAt: '16:00', maxHours: 6 }],
  outcomes: [{ kind: 'PLO', code: 'PLO2' }], ...over,
});
