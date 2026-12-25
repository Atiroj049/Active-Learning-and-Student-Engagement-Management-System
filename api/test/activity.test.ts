import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Db } from '../src/db.js';
import { createApp } from '../src/app.js';
import { LocalAccountSource } from '../src/modules/access/local-account-source.js';
import { TEST_PASSWORD, testDb, testFiles } from './helpers.js';

const ORIGIN = 'http://localhost:5175';
let db: Db;
let app: ReturnType<typeof createApp>;

async function cookieFor(ref: string) {
  const res = await request(app).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ ref, password: TEST_PASSWORD });
  return res.headers['set-cookie'];
}

const valid = () => ({
  name: 'อบรม Docker เบื้องต้น',
  goal: 'นักศึกษาใช้ Docker รันระบบได้',
  activityType: 'camp',
  location: 'ห้อง SE-401',
  needsApproval: true,
  approvalRef: 'อว 0654.10/123',
  unitActivityCode: 'SE-2569-01',
  countsHours: true,
  hoursCriteriaSource: 'ประกาศ มทร.ล้านนา 2567 ข้อ 8',
  capacity: 40,
  days: [
    { day: '2027-01-15', startsAt: '09:00', endsAt: '16:00', maxHours: 6 },
    { day: '2027-01-16', startsAt: '09:00', endsAt: '12:00', maxHours: 3 },
  ],
  outcomes: [{ kind: 'PLO', code: 'PLO2' }, { kind: 'CLO', code: 'CLO3', courseCode: 'ENGSE203' }],
});

beforeAll(async () => {
  db = await testDb();
  app = createApp({ db, accountSource: new LocalAccountSource(db), jwtSecret: 'test-secret-at-least-32-characters-long', webOrigin: ORIGIN, ...testFiles });
});
beforeEach(() => db.query('TRUNCATE activities CASCADE'));
afterAll(() => db.end());

const create = async (body: object, ref = 'T001') =>
  request(app).post('/api/v1/activities').set('Origin', ORIGIN).set('Cookie', await cookieFor(ref)).send(body);

describe('POST /api/v1/activities', () => {
  it('lets an organizer save an activity with its days and PLO/CLO (FR01.01–FR01.04)', async () => {
    const res = await create(valid());
    expect(res.status).toBe(201);
    const got = await request(app).get(`/api/v1/activities/${res.body.id}`).set('Cookie', await cookieFor('6512345678'));
    expect(got.status).toBe(200);
    expect(got.body).toMatchObject({
      name: 'อบรม Docker เบื้องต้น', organizerRef: 'T001', registrationOpen: false, capacity: 40,
      days: [{ day: '2027-01-15', startsAt: '09:00', endsAt: '16:00', maxHours: 6 }, { day: '2027-01-16', maxHours: 3 }],
      outcomes: [
        { kind: 'CLO', code: 'CLO3', version: '2569.2', courseCode: 'ENGSE203' },
        { kind: 'PLO', code: 'PLO2', version: '2569.2', courseCode: null },
      ],
    });
  });

  it('refuses a student (403) and an anonymous user (401)', async () => {
    expect((await create(valid(), '6512345678')).status).toBe(403);
    expect((await request(app).post('/api/v1/activities').set('Origin', ORIGIN).send(valid())).status).toBe(401);
  });

  it('requires the approval ref only when approval is needed (FR01.02)', async () => {
    expect((await create({ ...valid(), approvalRef: '' })).body.errors).toHaveProperty('approvalRef');
    expect((await create({ ...valid(), needsApproval: false, approvalRef: '', unitActivityCode: '' })).status).toBe(201);
  });

  it.each([0, 10, 2.5])('rejects %s max hours per day and states the accepted range (FR01.07)', async (maxHours) => {
    const res = await create({ ...valid(), days: [{ day: '2027-01-15', startsAt: '09:00', endsAt: '16:00', maxHours }] });
    expect(res.status).toBe(400);
    expect(res.body.errors['days.0.maxHours']).toMatch(/1–7/);
  });

  it('rejects max hours longer than that day\'s schedule (FR01.04)', async () => {
    const res = await create({ ...valid(), days: [{ day: '2027-01-16', startsAt: '09:00', endsAt: '12:00', maxHours: 4 }] });
    expect(res.body.errors['days.0.maxHours']).toMatch(/1–3/);
  });

  it('saves an activity that does not count hours without max hours (FR01.05)', async () => {
    const res = await create({
      ...valid(), countsHours: false, hoursCriteriaSource: '',
      days: [{ day: '2027-01-15', startsAt: '09:00', endsAt: '16:00' }],
    });
    expect(res.status).toBe(201);
  });

  it('rejects an unknown PLO/CLO code and an empty day list', async () => {
    const res = await create({ ...valid(), days: [], outcomes: [{ kind: 'PLO', code: 'PLO99' }] });
    expect(Object.keys(res.body.errors)).toEqual(expect.arrayContaining(['days', 'outcomes']));
  });

  it('names every unknown code, and refuses repeated or malformed outcomes', async () => {
    const outcomes = async (value: unknown) => (await create({ ...valid(), outcomes: value })).body.errors?.outcomes;
    expect(await outcomes([{ kind: 'PLO', code: 'PLO99' }, { kind: 'CLO', code: 'CLO99', courseCode: 'ENGSE203' }])).toMatch(/PLO99, ENGSE203 CLO99/);
    expect(await outcomes([{ kind: 'PLO', code: 'PLO2' }, { kind: 'PLO', code: 'PLO2' }])).toMatch(/ซ้ำ/);
    expect(await outcomes('PLO2')).toBeTruthy();
  });

  it('keeps "enter a valid date" when two days are both blank, and still catches real repeats', async () => {
    const day = (d: string) => ({ ...valid().days[0], day: d });
    expect((await create({ ...valid(), days: [day(''), day('')] })).body.errors['days.1.day']).toMatch(/ให้ถูกต้อง/);
    expect((await create({ ...valid(), days: [day('2027-01-15'), day('2027-01-15')] })).body.errors['days.1.day']).toMatch(/ซ้ำ/);
  });

  it('reports a missing start time, a missing countsHours and oversized input on their own fields', async () => {
    const start = await create({ ...valid(), days: [{ ...valid().days[0], startsAt: '' }] });
    expect(Object.keys(start.body.errors)).toEqual(['days.0.startsAt']);
    expect((await create({ ...valid(), countsHours: undefined })).body.errors).toHaveProperty('countsHours');
    expect((await create({ ...valid(), name: 'ก'.repeat(201) })).body.errors).toHaveProperty('name');
    expect((await create({ ...valid(), capacity: 3_000_000_000 })).body.errors).toHaveProperty('capacity');
    const days = Array.from({ length: 61 }, (_, i) => ({ ...valid().days[0], day: new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10) }));
    expect((await create({ ...valid(), days })).body.errors).toHaveProperty('days');
  });

  it('keeps the deferred E-ticket routes (CR-8) off by default', async () => {
    const id = (await create(valid())).body.id;
    expect((await request(app).get(`/api/v1/activities/${id}/ticket`).set('Cookie', await cookieFor('6512345678'))).status).toBe(404);
    const scan = await request(app).post(`/api/v1/activities/${id}/attendance/2027-01-15/scan`).set('Origin', ORIGIN).set('Cookie', await cookieFor('T001')).send({ token: 'x' });
    expect(scan.status).toBe(404);
    expect(scan.body.code).toBeUndefined();
  });

  it('rejects a capacity below 1 but allows no limit (FR02.06)', async () => {
    expect((await create({ ...valid(), capacity: 0 })).body.errors).toHaveProperty('capacity');
    expect((await create({ ...valid(), capacity: null })).status).toBe(201);
  });
});

describe('PUT /api/v1/activities/:id', () => {
  it('lets only the owning organizer edit', async () => {
    const id = (await create(valid())).body.id;
    const edit = async (ref: string) => request(app).put(`/api/v1/activities/${id}`).set('Origin', ORIGIN)
      .set('Cookie', await cookieFor(ref)).send({ ...valid(), name: 'ชื่อใหม่', days: [valid().days[0]] });
    expect((await edit('T002')).status).toBe(403);
    expect((await edit('T001')).status).toBe(200);
    const got = await request(app).get(`/api/v1/activities/${id}`).set('Cookie', await cookieFor('T001'));
    expect(got.body.name).toBe('ชื่อใหม่');
    expect(got.body.days).toHaveLength(1);
  });
});

describe('PATCH /api/v1/activities/:id/registration (FR02.01)', () => {
  it('lets the owning organizer open and close registration', async () => {
    const id = (await create(valid())).body.id;
    const set = async (ref: string, open: boolean) => request(app).patch(`/api/v1/activities/${id}/registration`)
      .set('Origin', ORIGIN).set('Cookie', await cookieFor(ref)).send({ open });
    expect((await set('T002', true)).status).toBe(403);
    expect((await set('T001', true)).body).toEqual({ registrationOpen: true });
    expect((await set('T001', false)).body).toEqual({ registrationOpen: false });
  });
});

describe('GET /api/v1/activities', () => {
  it('lists every activity, or only mine with ?mine=1', async () => {
    await create(valid(), 'T001');
    await create({ ...valid(), name: 'ของ T002' }, 'T002');
    const all = await request(app).get('/api/v1/activities').set('Cookie', await cookieFor('6512345678'));
    expect(all.body).toHaveLength(2);
    const mine = await request(app).get('/api/v1/activities?mine=1').set('Cookie', await cookieFor('T002'));
    expect(mine.body.map((a: { name: string }) => a.name)).toEqual(['ของ T002']);
    expect(mine.body[0]).toMatchObject({ firstDay: '2027-01-15', lastDay: '2027-01-16', registrationOpen: false });
  });

  it('returns 404 for an unknown or out-of-range activity id', async () => {
    const cookie = await cookieFor('T001');
    for (const id of ['999999', 'abc', '99999999999']) {
      expect((await request(app).get(`/api/v1/activities/${id}`).set('Cookie', cookie)).status).toBe(404);
    }
  });

  it('answers 400, not 500, to a broken JSON body', async () => {
    const res = await request(app).post('/api/v1/activities').set('Origin', ORIGIN).set('Cookie', await cookieFor('T001'))
      .set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
  });
});
