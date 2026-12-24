import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Db } from '../src/db.js';
import { createApp } from '../src/app.js';
import { LocalAccountSource } from '../src/modules/access/local-account-source.js';
import { TEST_PASSWORD, testDb, testFiles } from './helpers.js';

const ORIGIN = 'http://localhost:5175';
const S1 = '6512345678';
const S2 = '6512345679';
const DAY = '2027-01-16';
let db: Db;
let app: ReturnType<typeof createApp>;
let id: number;
const cookies: Record<string, string[]> = {};

const call = (ref: string, method: 'get' | 'post' | 'put' | 'patch' | 'delete', url: string, body?: object) =>
  request(app)[method](`/api/v1${url}`).set('Origin', ORIGIN).set('Cookie', cookies[ref]).send(body);
const grant = (to: string, by = 'T001', activityId = id) => call(by, 'put', `/activities/${activityId}/recorders/${to}`);
const revoke = (from: string, by = 'T001') => call(by, 'delete', `/activities/${id}/recorders/${from}`);
const sheet = (ref: string) => call(ref, 'get', `/activities/${id}/attendance?day=${DAY}`);
const record = (ref: string, student: string, over: object = {}) =>
  call(ref, 'put', `/activities/${id}/attendance/${DAY}/${student}`, { attended: true, evidence: 'ใบลงชื่อ หน้า 1', hours: 6, ...over });

async function activity(name: string) {
  const res = await call('T001', 'post', '/activities', {
    name, goal: 'สร้างเว็บแอปได้', activityType: 'camp', location: 'SE-401', needsApproval: false,
    countsHours: true, hoursCriteriaSource: 'ประกาศ 2567 ข้อ 8', capacity: null,
    days: [{ day: DAY, startsAt: '09:00', endsAt: '16:00', maxHours: 6 }], outcomes: [],
  });
  await call('T001', 'patch', `/activities/${res.body.id}/registration`, { open: true });
  return res.body.id as number;
}

beforeAll(async () => {
  db = await testDb();
  app = createApp({ db, accountSource: new LocalAccountSource(db), jwtSecret: 'test-secret-at-least-32-characters-long', webOrigin: ORIGIN, ...testFiles, eticket: true });
  for (const ref of ['T001', 'T002', 'R001', 'R002', S1, S2]) {
    const res = await request(app).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ ref, password: TEST_PASSWORD });
    cookies[ref] = res.headers['set-cookie'] as unknown as string[];
  }
});
beforeEach(async () => {
  await db.query('TRUNCATE activities CASCADE');
  id = await activity('ค่าย Next.js');
  await call(S1, 'post', `/activities/${id}/registrations`);
  await call(S2, 'post', `/activities/${id}/registrations`);
});
afterAll(() => db.end());

describe('granting and revoking recorders (P5-FR03.09)', () => {
  it('lets the owner grant, list and revoke, and keeps who and when', async () => {
    const granted = await grant('R001');
    expect(granted.status).toBe(200);
    expect(granted.body).toEqual({ accountRef: 'R001', displayName: 'ผู้บันทึก หนึ่ง', grantedBy: 'T001', grantedAt: expect.any(String) });
    expect((await call('T001', 'get', `/activities/${id}/recorders`)).body).toEqual([granted.body]);
    expect((await revoke('R001')).status).toBe(204);
    expect((await call('T001', 'get', `/activities/${id}/recorders`)).body).toEqual([]);
    const { rows } = await db.query('SELECT account_ref, granted_by, granted_at, revoked_by, revoked_at FROM activity_recorders');
    expect(rows).toEqual([{ account_ref: 'R001', granted_by: 'T001', granted_at: expect.any(Date), revoked_by: 'T001', revoked_at: expect.any(Date) }]);
  });

  it('answers a repeated grant with the same grant, even when requests arrive together', async () => {
    const [a, b] = await Promise.all([grant(S2), grant(S2)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(a.body).toEqual(b.body);
    expect((await db.query('SELECT 1 FROM activity_recorders')).rowCount).toBe(1);
  });

  it('starts a new grant after a revoke and keeps the old one as history', async () => {
    await grant('R001');
    await revoke('R001');
    expect((await grant('R001')).status).toBe(200);
    expect((await sheet('R001')).status).toBe(200);
    expect((await db.query('SELECT 1 FROM activity_recorders')).rowCount).toBe(2);
  });

  it('refuses an unknown account and the owner', async () => {
    for (const ref of ['nobody', 'T001']) {
      const res = await grant(ref);
      expect(res.status).toBe(422);
      expect(res.body.code).toBe('ACCOUNT_NOT_RECORDER');
    }
  });

  it('answers 404 for an unknown activity and for revoking someone without a grant', async () => {
    expect((await grant('R001', 'T001', 999999)).status).toBe(404);
    expect((await revoke('R001')).status).toBe(404);
  });

  it('is only for the owner, not for other organizers or the recorders themselves', async () => {
    await grant('R001');
    for (const ref of ['T002', 'R001', S1]) {
      expect((await call(ref, 'get', `/activities/${id}/recorders`)).status).toBe(403);
      expect((await grant('R002', ref)).status).toBe(403);
      expect((await revoke('R001', ref)).status).toBe(403);
    }
    expect((await call('T001', 'get', `/activities/${id}/recorders`)).body).toHaveLength(1);
  });
});

describe('recording by a delegated recorder (P5-FR03.01, P5-FR03.09, DR-02)', () => {
  it('opens the sheet and saves for the granted recorder only (TC-DR02-05, -06, -11, -12)', async () => {
    await grant('R001');
    expect((await sheet('R001')).body.rows.map((r: { studentRef: string }) => r.studentRef)).toEqual([S1, S2]);
    expect((await sheet('R002')).status).toBe(403);
    expect((await record('R002', S1)).status).toBe(403);
    expect((await record('R001', S1)).status).toBe(200);
    expect((await sheet('T001')).body.rows[0]).toMatchObject({ studentRef: S1, hours: 6, status: 'verified' });
    expect((await db.query('SELECT recorded_by FROM attendance')).rows).toEqual([{ recorded_by: 'R001' }]);
  });

  it('lets a student record others but never their own row; the owner fills it', async () => {
    await grant(S2);
    expect((await record(S2, S1)).status).toBe(200);
    const own = await record(S2, S2);
    expect(own.status).toBe(403);
    expect(own.body.code).toBe('FORBIDDEN');
    expect((await sheet('T001')).body.rows[1]).toMatchObject({ studentRef: S2, status: 'pending' });
    expect((await record('T001', S2, { hours: 3 })).status).toBe(200);
    expect((await record(S2, S2, { reason: 'ขอแก้' })).status).toBe(403);
    expect((await sheet('T001')).body.rows[1].hours).toBe(3);
  });

  it('keeps a student from scanning or undoing their own E-ticket', async () => {
    await grant(S2);
    const { token } = (await call(S2, 'get', `/activities/${id}/ticket`)).body;
    expect((await call(S2, 'post', `/activities/${id}/attendance/${DAY}/scan`, { token })).status).toBe(403);
    expect((await call('T001', 'post', `/activities/${id}/attendance/${DAY}/scan`, { token })).status).toBe(201);
    expect((await call(S2, 'delete', `/activities/${id}/attendance/${DAY}/${S2}/scan`)).status).toBe(403);
  });

  it('stops at once after a revoke, and keeps what was recorded', async () => {
    await grant('R001');
    await record('R001', S1);
    await revoke('R001');
    expect((await sheet('R001')).status).toBe(403);
    expect((await record('R001', S2)).status).toBe(403);
    expect((await sheet('T001')).body.rows[0]).toMatchObject({ hours: 6, status: 'verified' });
  });

  it('covers one activity and nothing else of it', async () => {
    await grant('R001');
    const other = await activity('อบรม Docker');
    expect((await call('R001', 'get', `/activities/${other}/attendance?day=${DAY}`)).status).toBe(403);
    expect((await call('R001', 'put', `/activities/${id}`, {})).status).toBe(403);
    expect((await call('R001', 'get', `/activities/${id}/evidence`)).status).toBe(403);
  });
});

describe('activities a recorder sees (SRS ภาคผนวก ง)', () => {
  const names = async (ref: string, query = '') => (await call(ref, 'get', `/activities${query}`)).body.map((a: { name: string }) => a.name);

  it('shows recorder accounts only the activities granted to them', async () => {
    const other = await activity('อบรม Docker');
    await grant('R001');
    expect(await names('R001')).toEqual(['ค่าย Next.js']);
    expect(await names('R002')).toEqual([]);
    expect((await call('R001', 'get', `/activities/${id}`)).status).toBe(200);
    expect((await call('R001', 'get', `/activities/${other}`)).status).toBe(404);
    await revoke('R001');
    expect(await names('R001')).toEqual([]);
  });

  it('recording=1 lists what the caller may record: own and granted activities', async () => {
    await activity('อบรม Docker');
    await grant(S2);
    expect(await names(S2, '?recording=1')).toEqual(['ค่าย Next.js']);
    expect(await names(S2)).toHaveLength(2);
    expect(await names(S1, '?recording=1')).toEqual([]);
    expect(await names('T001', '?recording=1')).toHaveLength(2);
    expect(await names('T002', '?recording=1')).toEqual([]);
  });
});
