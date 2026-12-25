import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Db } from '../src/db.js';
import { createApp } from '../src/app.js';
import { LocalAccountSource } from '../src/modules/access/local-account-source.js';
import { TEST_PASSWORD, testDb, testFiles } from './helpers.js';

const ORIGIN = 'http://localhost:5175';
const S1 = '6512345678';
const S2 = '6512345679';
let db: Db;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string[]> = {};

async function as(ref: string) {
  cookies[ref] ??= (await request(app).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ ref, password: TEST_PASSWORD })).headers['set-cookie'] as unknown as string[];
  return cookies[ref];
}
const get = async (ref: string, url: string) => request(app).get(url).set('Cookie', await as(ref));
const send = async (ref: string, method: 'post' | 'put' | 'patch', url: string, body: object = {}) =>
  request(app)[method](url).set('Origin', ORIGIN).set('Cookie', await as(ref)).send(body);

async function activity(over: object = {}) {
  const res = await send('T001', 'post', '/api/v1/activities', {
    name: 'ค่าย Next.js', goal: 'สร้างเว็บแอปได้', activityType: 'camp', location: 'SE-401', needsApproval: false,
    countsHours: true, hoursCriteriaSource: 'ประกาศ 2567 ข้อ 8', capacity: null,
    days: [{ day: '2027-01-16', startsAt: '09:00', endsAt: '16:00', maxHours: 6 }, { day: '2027-01-17', startsAt: '13:00', endsAt: '16:00', maxHours: 3 }],
    outcomes: [], ...over,
  });
  expect(res.status).toBe(201);
  await send('T001', 'patch', `/api/v1/activities/${res.body.id}/registration`, { open: true });
  return res.body.id as number;
}
const register = (ref: string, id: number) => send(ref, 'post', `/api/v1/activities/${id}/registrations`);
const record = (ref: string, id: number, day: string, student: string, body: object) =>
  send(ref, 'put', `/api/v1/activities/${id}/attendance/${day}/${student}`, body);

beforeAll(async () => {
  db = await testDb();
  app = createApp({ db, accountSource: new LocalAccountSource(db), jwtSecret: 'test-secret-at-least-32-characters-long', webOrigin: ORIGIN, ...testFiles, eticket: true });
});
beforeEach(() => db.query('TRUNCATE activities CASCADE'));
afterAll(() => db.end());

describe('POST /api/v1/activities/:id/registrations', () => {
  it('registers a student once and shows the count (FR02.02, FR02.03)', async () => {
    const id = await activity({ capacity: 40 });
    expect((await register(S1, id)).status).toBe(201);
    const again = await register(S1, id);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('REGISTRATION_DUPLICATE');
    const got = await get(S1, `/api/v1/activities/${id}`);
    expect(got.body).toMatchObject({ registeredCount: 1, registered: true });
    expect((await get(S2, `/api/v1/activities/${id}`)).body.registered).toBe(false);
  });

  it('refuses when registration is closed (FR02.04)', async () => {
    const id = await activity();
    await send('T001', 'patch', `/api/v1/activities/${id}/registration`, { open: false });
    const res = await register(S1, id);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('REGISTRATION_CLOSED');
  });

  it('never goes over capacity, even when requests arrive together (FR02.07, ADR-02)', async () => {
    const id = await activity({ capacity: 1 });
    const results = await Promise.all([register(S1, id), register(S2, id)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409)!.body.code).toBe('REGISTRATION_FULL');
    expect((await get(S1, `/api/v1/activities/${id}`)).body.registeredCount).toBe(1);
  });

  it('refuses when the student record cannot be found (FR02.05)', async () => {
    const id = await activity();
    await as(S2);
    await db.query(`UPDATE accounts SET role = 'recorder' WHERE ref = $1`, [S2]); // signed in, then changed by a re-import
    const res = await register(S2, id);
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('STUDENT_NOT_FOUND');
    await db.query(`UPDATE accounts SET role = 'student' WHERE ref = $1`, [S2]);
  });

  it('lets only students register, and 404s an unknown activity', async () => {
    const id = await activity();
    expect((await register('T001', id)).status).toBe(403);
    expect((await register(S1, 999999)).status).toBe(404);
  });
});

describe('attendance and hours per activity day (FR03, CR-5)', () => {
  it('lets the owner record a day; the sheet shows registered students and pending rows', async () => {
    const id = await activity();
    await register(S1, id);
    await register(S2, id);
    const saved = await record('T001', id, '2027-01-16', S1, { attended: true, evidence: 'ใบลงชื่อ หน้า 1 ลำดับ 4', hours: 6 });
    expect(saved.status).toBe(200);
    const sheet = await get('T001', `/api/v1/activities/${id}/attendance?day=2027-01-16`);
    expect(sheet.status).toBe(200);
    expect(sheet.body.rows).toMatchObject([
      { studentRef: S1, displayName: 'สมชาย ใจดี', attended: true, evidence: 'ใบลงชื่อ หน้า 1 ลำดับ 4', hours: 6, status: 'verified' },
      { studentRef: S2, attended: null, hours: null, status: 'pending' },
    ]);
  });

  it('keeps other organizers and students out (DR-02)', async () => {
    const id = await activity();
    await register(S1, id);
    expect((await get('T002', `/api/v1/activities/${id}/attendance?day=2027-01-16`)).status).toBe(403);
    expect((await record('T002', id, '2027-01-16', S1, { attended: true, evidence: 'x', hours: 1 })).status).toBe(403);
    expect((await record(S1, id, '2027-01-16', S1, { attended: true, evidence: 'x', hours: 1 })).status).toBe(403);
  });

  it('rejects hours outside 0 or 1..max of that day, and a missing evidence (FR03.02, FR03.07)', async () => {
    const id = await activity();
    await register(S1, id);
    const bad = await record('T001', id, '2027-01-17', S1, { attended: true, evidence: 'ใบลงชื่อ', hours: 4 });
    expect(bad.status).toBe(400);
    expect(bad.body.errors.hours).toBe('ต้องเป็นจำนวนเต็ม 0 หรือ 1–3');
    expect((await record('T001', id, '2027-01-17', S1, { attended: true, evidence: 'ใบลงชื่อ', hours: 1.5 })).status).toBe(400);
    expect((await record('T001', id, '2027-01-17', S1, { attended: true, evidence: ' ', hours: 3 })).body.errors.evidence).toBeTruthy();
    expect((await record('T001', id, '2027-01-17', S1, { attended: false, evidence: 'ใบลงชื่อ', hours: 2 })).body.errors.hours).toBeTruthy();
    expect((await record('T001', id, '2027-01-18', S1, { attended: true, evidence: 'ใบลงชื่อ', hours: 1 })).status).toBe(404);
    expect((await record('T001', id, '2027-01-17', S2, { attended: true, evidence: 'ใบลงชื่อ', hours: 1 })).status).toBe(404);
  });

  it('stores 0 hours for an activity that does not count hours (CR-6)', async () => {
    const id = await activity({ countsHours: false, hoursCriteriaSource: null, days: [{ day: '2026-12-05', startsAt: '08:30', endsAt: '12:00' }] });
    await register(S1, id);
    expect((await record('T001', id, '2026-12-05', S1, { attended: true, evidence: 'ใบลงชื่อ' })).status).toBe(200);
    const sheet = await get('T001', `/api/v1/activities/${id}/attendance?day=2026-12-05`);
    expect(sheet.body.rows[0]).toMatchObject({ attended: true, hours: 0, status: 'verified' });
  });

  it('answers 409, not 500, when a day that counts hours has no max hours', async () => {
    const id = await activity();
    await register(S1, id);
    await db.query('UPDATE activity_days SET max_hours = NULL WHERE activity_id = $1', [id]);
    expect((await record('T001', id, '2027-01-16', S1, { attended: true, evidence: 'ใบลงชื่อ', hours: 1 })).status).toBe(409);
  });

  it('needs a reason to change a verified row and keeps the history (FR03.03)', async () => {
    const id = await activity();
    await register(S1, id);
    await record('T001', id, '2027-01-16', S1, { attended: true, evidence: 'ใบลงชื่อ', hours: 6 });
    const noReason = await record('T001', id, '2027-01-16', S1, { attended: true, evidence: 'ใบลงชื่อ', hours: 4 });
    expect(noReason.status).toBe(400);
    expect(noReason.body.errors.reason).toBeTruthy();
    expect(noReason.body.code).toBe('REASON_REQUIRED');
    const tooLong = await record('T001', id, '2027-01-16', S1, { attended: true, evidence: 'ใบลงชื่อ', hours: 4, reason: 'ก'.repeat(501) });
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.errors.reason).toBe('ไม่เกิน 500 ตัวอักษร');
    expect((await record('T001', id, '2027-01-16', S1, { attended: true, evidence: 'ใบลงชื่อ', hours: 4, reason: 'ออกก่อน 14:00' })).status).toBe(200);
    const { rows } = await db.query('SELECT old_hours, new_hours, reason, changed_by FROM attendance_history');
    expect(rows).toEqual([{ old_hours: 6, new_hours: 4, reason: 'ออกก่อน 14:00', changed_by: 'T001' }]);
  });

  it('totals only verified hours, one row per activity day, on my hours (FR03.04–FR03.06)', async () => {
    const id = await activity();
    await register(S1, id);
    await record('T001', id, '2027-01-16', S1, { attended: true, evidence: 'ใบลงชื่อ', hours: 6 });
    await record('T001', id, '2027-01-16', S1, { attended: true, evidence: 'ใบลงชื่อ', hours: 5, reason: 'แก้' });
    const mine = await get(S1, '/api/v1/me/hours');
    expect(mine.status).toBe(200);
    expect(mine.body).toMatchObject({
      totalHours: 5, pendingCount: 1,
      rows: [
        { activityId: id, day: '2027-01-17', attended: null, hours: null, status: 'pending' },
        { activityId: id, day: '2027-01-16', attended: true, hours: 5, status: 'verified' },
      ],
    });
    expect((await get('T001', '/api/v1/me/hours')).status).toBe(403);
  });

  it('refuses to drop an activity day that already has attendance', async () => {
    const id = await activity();
    await register(S1, id);
    await record('T001', id, '2027-01-17', S1, { attended: true, evidence: 'ใบลงชื่อ', hours: 3 });
    const act = (await get('T001', `/api/v1/activities/${id}`)).body;
    const res = await send('T001', 'put', `/api/v1/activities/${id}`, { ...act, days: [act.days[0]] });
    expect(res.status).toBe(409);
    const keep = await send('T001', 'put', `/api/v1/activities/${id}`, { ...act, name: 'ค่าย Next.js รุ่น 2' });
    expect(keep.status).toBe(200);
    expect((await get('T001', `/api/v1/activities/${id}/attendance?day=2027-01-17`)).body.rows[0].hours).toBe(3);
  });

  it('refuses a capacity below the number already registered, and leaves the activity as it was', async () => {
    const id = await activity({ capacity: 5 });
    await register(S1, id);
    await register(S2, id);
    const act = (await get('T001', `/api/v1/activities/${id}`)).body;
    const res = await send('T001', 'put', `/api/v1/activities/${id}`, { ...act, name: 'ชื่อใหม่', capacity: 1 });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ code: 'VALIDATION_ERROR', errors: { capacity: expect.stringContaining('2 คน') } });
    expect((await get('T001', `/api/v1/activities/${id}`)).body).toMatchObject({ name: act.name, capacity: 5 });
    expect((await send('T001', 'put', `/api/v1/activities/${id}`, { ...act, capacity: 2 })).status).toBe(200);
  });

  it('refuses to lower the hours of a day, or stop counting hours, below what is recorded (P5-FR01.07)', async () => {
    const id = await activity();
    await register(S1, id);
    await record('T001', id, '2027-01-16', S1, { attended: true, evidence: 'ใบลงชื่อ', hours: 5 });
    const act = (await get('T001', `/api/v1/activities/${id}`)).body;
    const save = (over: object) => send('T001', 'put', `/api/v1/activities/${id}`, { ...act, ...over });
    const max = (first: number, second = 3) => [act.days[1], act.days[0]].map((d, i) => ({ ...d, maxHours: i ? first : second }));

    const low = await save({ name: 'ชื่อใหม่', days: max(4) });
    expect(low.status).toBe(400);
    expect(low.body).toMatchObject({ code: 'VALIDATION_ERROR', errors: { 'days.1.maxHours': expect.stringContaining('5 ชั่วโมง') } });
    const off = await save({ countsHours: false });
    expect(off.status).toBe(400);
    expect(off.body.errors).toEqual({ countsHours: expect.stringContaining('5 ชั่วโมง') });
    expect((await get('T001', `/api/v1/activities/${id}`)).body).toMatchObject({ name: act.name, countsHours: true, days: act.days });

    expect((await save({ days: max(5, 1) })).status).toBe(200); // down to the recorded hours, and a day with no record
    await record('T001', id, '2027-01-16', S1, { attended: false, evidence: 'ใบลงชื่อ', hours: 0, reason: 'บันทึกผิดคน' });
    expect((await save({ countsHours: false })).status).toBe(200);
  });

  it('refuses hours above a limit that is being lowered at the same moment', async () => {
    const id = await activity();
    await register(S1, id);
    const c = await db.connect();
    try {
      await c.query('BEGIN');
      await c.query('UPDATE activities SET updated_at = now() WHERE id = $1', [id]);
      await c.query("UPDATE activity_days SET max_hours = 2 WHERE activity_id = $1 AND day = '2027-01-16'", [id]);
      const saving = record('T001', id, '2027-01-16', S1, { attended: true, evidence: 'ใบลงชื่อ', hours: 6 }).then((r) => r);
      await new Promise((r) => setTimeout(r, 300)); // the save has read the old limit and now waits for this transaction
      await c.query('COMMIT');
      expect((await saving).body).toMatchObject({ code: 'VALIDATION_ERROR', errors: { hours: expect.any(String) } });
    } finally { c.release(); }
    expect((await get('T001', `/api/v1/activities/${id}/attendance?day=2027-01-16`)).body.rows[0].status).toBe('pending');
  });

  it('counts registrations and pending rows on my activities', async () => {
    const id = await activity();
    await register(S1, id);
    await register(S2, id);
    await record('T001', id, '2027-01-16', S1, { attended: true, evidence: 'ใบลงชื่อ', hours: 6 });
    const list = await get('T001', '/api/v1/activities?mine=1');
    expect(list.body[0]).toMatchObject({ registeredCount: 2, pendingCount: 3 });
  });
});

describe('error codes (openapi.yaml)', () => {
  it('sends the code the design names for each refusal', async () => {
    const id = await activity();
    await register(S1, id);
    const body = { attended: true, evidence: 'ใบลงชื่อ', hours: 3 };
    await record('T001', id, '2027-01-17', S1, body);
    const act = (await get('T001', `/api/v1/activities/${id}`)).body;
    const login = (data: object, origin = ORIGIN) => request(app).post('/api/v1/auth/login').set('Origin', origin).send(data);
    expect((await request(app).get('/api/v1/activities')).body.code).toBe('UNAUTHENTICATED');
    expect((await login({ ref: S1, password: 'wrong' })).body.code).toBe('INVALID_CREDENTIALS');
    expect((await login({}, 'http://evil.example')).body.code).toBe('ORIGIN_NOT_ALLOWED');
    expect((await register('T001', id)).body.code).toBe('FORBIDDEN');
    expect((await record('T002', id, '2027-01-16', S1, body)).body.code).toBe('FORBIDDEN');
    expect((await register(S1, 999999)).body.code).toBe('NOT_FOUND');
    expect((await record('T001', id, '2027-01-17', S1, { ...body, hours: 4 })).body.code).toBe('VALIDATION_ERROR');
    expect((await record('T001', id, '2027-01-17', S2, body)).body.code).toBe('NOT_REGISTERED');
    expect((await send('T001', 'put', `/api/v1/activities/${id}`, { ...act, days: [act.days[0]] })).body.code).toBe('DAY_HAS_ATTENDANCE');
  });
});

describe('E-ticket QR (CR-8)', () => {
  const ticket = async (ref: string, id: number) => get(ref, `/api/v1/activities/${id}/ticket`);
  const scan = (ref: string, id: number, day: string, token: string) =>
    send(ref, 'post', `/api/v1/activities/${id}/attendance/${day}/scan`, { token });

  it('gives a registered student one signed ticket for every day of the activity', async () => {
    const id = await activity();
    expect((await ticket(S1, id)).status).toBe(404); // not registered yet
    await register(S1, id);
    const t = await ticket(S1, id);
    expect(t.status).toBe(200);
    expect(t.body).toMatchObject({ studentRef: S1, displayName: 'สมชาย ใจดี', days: [{ day: '2027-01-16', status: 'pending' }, { day: '2027-01-17' }] });
    expect(t.body.token).toMatch(/^P5T1\./);
    expect((await ticket('T001', id)).status).toBe(403);
  });

  it('a valid scan = attended + that day\'s max hours + verified at once; a second scan the same day adds nothing', async () => {
    const id = await activity();
    await register(S1, id);
    const { token } = (await ticket(S1, id)).body;
    const first = await scan('T001', id, '2027-01-17', token);
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ result: 'checked_in', studentRef: S1, displayName: 'สมชาย ใจดี', hours: 3 });
    const again = await scan('T001', id, '2027-01-17', token);
    expect(again.status).toBe(200);
    expect(again.body.result).toBe('duplicate');
    const sheet = await get('T001', `/api/v1/activities/${id}/attendance?day=2027-01-17`);
    expect(sheet.body.rows[0]).toMatchObject({ attended: true, hours: 3, status: 'verified', source: 'scan' });
    expect(sheet.body.rows[0].evidence).toMatch(/^สแกน E-ticket \d\d:\d\d$/);
    expect((await get(S1, '/api/v1/me/hours')).body.totalHours).toBe(3);
  });

  it('rejects a forged token, a token of another activity, and other organizers', async () => {
    const id = await activity();
    const other = await activity({ name: 'อบรม Docker เบื้องต้น' });
    await register(S1, id);
    await register(S1, other);
    const { token } = (await ticket(S1, id)).body;
    const forged = await scan('T001', id, '2027-01-16', token.replace(S1, S2));
    expect(forged.status).toBe(400);
    expect(forged.body.code).toBe('invalid');
    expect((await scan('T001', id, '2027-01-16', 'hello')).body.code).toBe('invalid');
    const wrong = await scan('T001', other, '2027-01-16', token);
    expect(wrong.status).toBe(409);
    expect(wrong.body).toMatchObject({ code: 'other_activity' });
    expect(wrong.body.message).toContain('ค่าย Next.js');
    expect((await scan('T002', id, '2027-01-16', token)).status).toBe(403);
  });

  it('stores 0 hours when the activity does not count hours (CR-6)', async () => {
    const id = await activity({ countsHours: false, hoursCriteriaSource: null, days: [{ day: '2026-12-05', startsAt: '08:30', endsAt: '12:00' }] });
    await register(S1, id);
    const res = await scan('T001', id, '2026-12-05', (await ticket(S1, id)).body.token);
    expect(res.body).toMatchObject({ result: 'checked_in', hours: 0 });
  });

  it('lets the recorder undo a scan that does not match the card, but not a manual record', async () => {
    const id = await activity();
    await register(S1, id);
    await register(S2, id);
    await scan('T001', id, '2027-01-16', (await ticket(S1, id)).body.token);
    await record('T001', id, '2027-01-16', S2, { attended: true, evidence: 'ใบลงชื่อ', hours: 6 });
    const undo = (ref: string) => request(app).delete(`/api/v1/activities/${id}/attendance/2027-01-16/${ref}/scan`).set('Origin', ORIGIN);
    expect((await undo(S1).set('Cookie', await as('T002'))).status).toBe(403);
    expect((await undo(S1).set('Cookie', await as('T001'))).status).toBe(204);
    expect((await undo(S2).set('Cookie', await as('T001'))).status).toBe(409);
    const rows = (await get('T001', `/api/v1/activities/${id}/attendance?day=2027-01-16`)).body.rows;
    expect(rows.map((r: { status: string }) => r.status)).toEqual(['pending', 'verified']);
  });
});

describe('bad input is refused with 400 or 404, never 500', () => {
  it('a day that does not exist in the calendar', async () => {
    const id = await activity();
    expect((await get('T001', `/api/v1/activities/${id}/attendance?day=2026-13-45`)).status).toBe(404);
    expect((await record('T001', id, '2026-02-30', S1, { attended: true, evidence: 'x', hours: 1 })).status).toBe(404);
  });
  it('a NUL character in a text', async () => {
    const id = await activity();
    await register(S1, id);
    expect((await get('T001', '/api/v1/activities?q=%00')).status).toBe(400);
    const res = await record('T001', id, '2027-01-16', S1, { attended: true, evidence: 'a\u0000', hours: 1 });
    expect([res.status, res.body.code]).toEqual([400, 'VALIDATION_ERROR']);
  });
});
