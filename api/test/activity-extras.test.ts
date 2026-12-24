import { readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { activityBody, ORIGIN, testClient, testFiles } from './helpers.js';

const S1 = '6512345678';
const S2 = '6512345679';
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('pixels')]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('pixels')]);
let t: Awaited<ReturnType<typeof testClient>>;

const day = (d: string) => ({ day: d, startsAt: '09:00', endsAt: '16:00', maxHours: 6 });
const make = async (over: object = {}, by = 'T001') => (await t.call(by, 'post', '/activities', activityBody(over))).body.id as number;
const list = async (ref: string, query = '') => (await t.call(ref, 'get', `/activities${query}`)).body as { id: number; pinned?: boolean; latestReport?: unknown }[];
const names = async (query: string, ref = S1) => ((await t.call(ref, 'get', `/activities${query}`)).body as { name: string }[]).map((a) => a.name);
const stored = () => readdirSync(path.join(testFiles.filesDir, 'private'));

beforeAll(async () => { t = await testClient(); });
beforeEach(async () => { await t.db.query('TRUNCATE activities CASCADE'); });
afterAll(() => t.db.end());

describe('description (P5-FR01.01, CR-23)', () => {
  it('is optional, trimmed and kept with its line breaks', async () => {
    const id = await make({ description: ' วันแรก\n<b>เรียน</b> ' });
    expect((await t.call(S1, 'get', `/activities/${id}`)).body.description).toBe('วันแรก\n<b>เรียน</b>');
    await t.call('T001', 'put', `/activities/${id}`, activityBody());
    expect((await t.call(S1, 'get', `/activities/${id}`)).body.description).toBeNull();
    const long = await t.call('T001', 'post', '/activities', activityBody({ description: 'ก'.repeat(5001) }));
    expect(long.body.errors).toHaveProperty('description');
  });
});

describe('search (P5-FR01.08)', () => {
  beforeEach(async () => {
    await make({ name: 'ค่าย Next.js', days: [day('2026-12-31'), day('2027-01-02')] });
    await make({ name: 'อบรม Git 100%', days: [day('2027-01-23')] });
    await make({ name: 'สัมมนา_อาชีพ', days: [day('2026-01-23')] });
  });

  it('finds part of the name in any case, and treats % and _ as plain text', async () => {
    expect(await names('?q=next')).toEqual(['ค่าย Next.js']);
    expect(await names(`?q=${encodeURIComponent('%')}`)).toEqual(['อบรม Git 100%']);
    expect(await names('?q=_')).toEqual(['สัมมนา_อาชีพ']);
    expect(await names('?q=')).toHaveLength(3);
  });

  it('matches year, month and day on the same activity day', async () => {
    expect(await names('?year=2027&month=1')).toEqual(['อบรม Git 100%', 'ค่าย Next.js']);
    expect(await names('?day=23')).toEqual(['อบรม Git 100%', 'สัมมนา_อาชีพ']);
    expect(await names('?year=2027&month=1&day=2&q=next')).toEqual(['ค่าย Next.js']);
    expect(await names('?year=2027&day=31')).toEqual([]); // 31 is in 2026, 2027 is another day
    expect(await names('?mine=1&q=git', 'T001')).toEqual(['อบรม Git 100%']);
    expect(await names('?mine=1&q=git', 'T002')).toEqual([]);
  });

  it('refuses values outside the range', async () => {
    for (const q of ['?month=13', '?day=0', '?year=2570', '?year=x', `?q=${'a'.repeat(101)}`, '?q=a&q=b']) {
      const res = await t.call(S1, 'get', `/activities${q}`);
      expect(res.status, q).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    }
  });
});

describe('pins (P5-FR02.08)', () => {
  it('puts a student\'s own pins first and shows them to nobody else', async () => {
    const old = await make({ days: [day('2026-01-01')] });
    const fresh = await make();
    expect((await t.call(S1, 'put', `/activities/${old}/pin`)).status).toBe(204);
    expect((await t.call(S1, 'put', `/activities/${old}/pin`)).status).toBe(204);
    expect((await list(S1)).map((a) => [a.id, a.pinned])).toEqual([[old, true], [fresh, false]]);
    expect((await list(S2)).map((a) => [a.id, a.pinned])).toEqual([[fresh, false], [old, false]]);
    expect((await list('T001'))[0]).not.toHaveProperty('pinned');
    for (let i = 0; i < 2; i++) expect((await t.call(S1, 'delete', `/activities/${old}/pin`)).status).toBe(204);
    expect((await list(S1)).map((a) => a.id)).toEqual([fresh, old]);
  });

  it('is for students and existing activities', async () => {
    const id = await make();
    expect((await t.call('T001', 'put', `/activities/${id}/pin`)).status).toBe(403);
    for (const bad of [999999, 'x']) expect((await t.call(S1, 'put', `/activities/${bad}/pin`)).status).toBe(404);
    expect((await t.call(S1, 'delete', '/activities/999999/pin')).status).toBe(404);
  });
});

describe('poster (P5-FR01.09, CON-05)', () => {
  const put = (id: number, file: Buffer | null, alt?: string, by = 'T001') => {
    const r = request(t.app).put(`/api/v1/activities/${id}/poster`).set('Origin', ORIGIN).set('Cookie', t.cookies[by]);
    if (alt !== undefined) r.field('alt', alt);
    return file ? r.attach('file', file, 'poster.png') : r;
  };

  it('stores one picture, replaces it and removes the old file', async () => {
    const id = await make();
    expect((await t.call(S1, 'get', `/activities/${id}/poster`)).status).toBe(404);
    expect((await put(id, PNG, ' โปสเตอร์ค่าย ')).status).toBe(204);
    const first = await t.call(S1, 'get', `/activities/${id}/poster`);
    expect(first.headers['content-type']).toBe('image/png');
    expect(first.headers['x-content-type-options']).toBe('nosniff');
    expect(first.body).toEqual(PNG);
    expect((await t.call(S1, 'get', `/activities/${id}`)).body.posterAlt).toBe('โปสเตอร์ค่าย');
    await put(id, JPG, 'ภาพใหม่');
    expect((await t.call(S1, 'get', `/activities/${id}/poster`)).headers['content-type']).toBe('image/jpeg');
    expect(stored()).toHaveLength(1);
    expect((await t.call('T001', 'delete', `/activities/${id}/poster`)).status).toBe(204);
    expect((await t.call('T001', 'delete', `/activities/${id}/poster`)).status).toBe(404);
    expect(stored()).toHaveLength(0);
    expect((await t.call(S1, 'get', `/activities/${id}`)).body.posterAlt).toBeNull();
  });

  it('refuses a missing file or description, another type and more than 5 MB', async () => {
    const id = await make();
    expect((await put(id, null, 'x')).body.errors).toHaveProperty('file');
    expect((await put(id, PNG)).body.errors).toHaveProperty('alt');
    expect((await put(id, PNG, 'ก'.repeat(251))).body.errors).toHaveProperty('alt');
    expect((await put(id, Buffer.from('%PDF-1.7'), 'x')).body.code).toBe('FILE_TYPE_NOT_ALLOWED');
    const big = await put(id, Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]), 'x');
    expect(big.status).toBe(413);
    expect(big.body.code).toBe('FILE_TOO_LARGE');
    expect(stored()).toHaveLength(0);
  });

  it('is changed by the organizer only, and hidden from a recorder without a grant', async () => {
    const id = await make();
    await put(id, PNG, 'x');
    for (const ref of ['T002', 'R001', S1]) {
      expect((await put(id, PNG, 'y', ref)).status).toBe(403);
      expect((await t.call(ref, 'delete', `/activities/${id}/poster`)).status).toBe(403);
    }
    expect((await t.call('R001', 'get', `/activities/${id}/poster`)).status).toBe(404);
  });
});

describe('the organizer\'s own list', () => {
  it('shows the latest report of my activities only', async () => {
    const id = await make();
    expect((await list('T001', '?mine=1'))[0].latestReport).toBeNull();
    await t.call('T001', 'post', `/activities/${id}/reports`);
    expect((await list('T001', '?mine=1'))[0].latestReport).toEqual({ version: 1, status: 'draft' });
    for (const ref of ['T002', S1]) expect((await list(ref))[0]).not.toHaveProperty('latestReport');
  });
});

describe('speed (P5-N03)', () => {
  it('answers a list of 1,000 activities well under 3 seconds', async () => {
    await t.db.query(`INSERT INTO activities (organizer_ref, name, goal, activity_type, location, needs_approval, counts_hours)
      SELECT 'T001', 'กิจกรรม ' || i, 'x', 'camp', 'x', false, false FROM generate_series(1, 1000) i`);
    await t.db.query(`INSERT INTO activity_days (activity_id, day, starts_at, ends_at) SELECT id, date '2026-01-01' + (id % 300), '09:00', '12:00' FROM activities`);
    await t.db.query(`INSERT INTO registrations (activity_id, student_ref) SELECT a.id, s.ref FROM activities a, accounts s WHERE s.role = 'student'`);
    const start = Date.now();
    expect(await list(S1)).toHaveLength(1000);
    expect(Date.now() - start).toBeLessThan(1500);
  });
});
