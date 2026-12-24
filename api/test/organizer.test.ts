import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { activityBody, testClient } from './helpers.js';

const S1 = '6512345678';
const S2 = '6512345679';
const [D1, D2] = ['2026-12-05', '2026-12-06'];
let t: Awaited<ReturnType<typeof testClient>>;
let id: number;

const make = async (by: string, over: object = {}) => {
  const made = (await t.call(by, 'post', '/activities', activityBody(over))).body.id as number;
  await t.call(by, 'patch', `/activities/${made}/registration`, { open: true });
  return made;
};
const record = (student: string, day: string, hours: number, extra: object = {}, by = 'T001', activityId = id) =>
  t.call(by, 'put', `/activities/${activityId}/attendance/${day}/${student}`, { attended: hours > 0, evidence: 'ใบลงชื่อ', hours, ...extra });

beforeAll(async () => { t = await testClient(); });
beforeEach(async () => {
  await t.db.query('TRUNCATE activities CASCADE');
  id = await make('T001');
  await t.call(S2, 'post', `/activities/${id}/registrations`);
  await t.call(S1, 'post', `/activities/${id}/registrations`);
});
afterAll(() => t.db.end());

describe('registered students (P5-FR02.02, DR-01)', () => {
  it('lists reference, name and time only, by reference, for the organizer and a granted recorder', async () => {
    const res = await t.call('T001', 'get', `/activities/${id}/registrations`);
    expect(res.body).toEqual([
      { studentRef: S1, displayName: 'สมชาย ใจดี', registeredAt: expect.any(String) }, { studentRef: S2, displayName: 'สมหญิง ขยัน', registeredAt: expect.any(String) }]);
    for (const ref of ['T002', 'R001', S1]) expect((await t.call(ref, 'get', `/activities/${id}/registrations`)).status).toBe(403);
    await t.call('T001', 'put', `/activities/${id}/recorders/R001`);
    expect((await t.call('R001', 'get', `/activities/${id}/registrations`)).status).toBe(200);
    expect((await t.call('T001', 'get', '/activities/999999/registrations')).status).toBe(404);
  });
});

describe('edit history (P5-FR03.03, P5-N02.02)', () => {
  const history = (ref = 'T001', query = '') => t.call(ref, 'get', `/activities/${id}/attendance/history${query}`);

  it('shows old and new values, reason, who and when, newest first', async () => {
    await record(S1, D1, 6);
    expect((await history()).body).toEqual([]); // a first record is not an edit
    await record(S1, D1, 4, { reason: 'ออกก่อนเวลา' });
    await record(S2, D1, 6);
    await record(S2, D1, 0, { reason: 'ลงชื่อแทนกัน', evidence: 'ใบลงชื่อ หน้า 2' });
    const { body } = await history();
    expect(body).toEqual([
      { studentRef: S2, displayName: 'สมหญิง ขยัน', day: D1, old: { attended: true, evidence: 'ใบลงชื่อ', hours: 6 }, new: { attended: false, evidence: 'ใบลงชื่อ หน้า 2', hours: 0 }, reason: 'ลงชื่อแทนกัน', changedBy: 'T001', changedByName: 'อ.ผู้จัด หนึ่ง', changedAt: expect.any(String) },
      expect.objectContaining({ studentRef: S1, reason: 'ออกก่อนเวลา' }),
    ]);
    expect((await history('T001', `?studentRef=${S1}`)).body).toHaveLength(1);
  });

  it('is for the organizer and a granted recorder', async () => {
    for (const ref of ['T002', 'R001', S1]) expect((await history(ref)).status).toBe(403);
    await t.call('T001', 'put', `/activities/${id}/recorders/R001`);
    expect((await history('R001')).status).toBe(200);
  });
});

describe('hours per student over a date range (P5-FR05.03, P5-FR05.05)', () => {
  const hours = (query = '', ref = 'T001') => t.call(ref, 'get', `/summary/hours${query}`);

  it('adds up verified hours of my own activities only, and says null while nothing is verified', async () => {
    await record(S1, D1, 6);
    await record(S1, D2, 3);
    const other = await make('T002');
    await t.call(S1, 'post', `/activities/${other}/registrations`);
    await record(S1, D1, 6, {}, 'T002', other);
    expect((await hours('?from=2026-12-01&to=2026-12-31')).body).toEqual({ from: '2026-12-01', to: '2026-12-31', students: [
      { studentRef: S1, displayName: 'สมชาย ใจดี', verifiedHours: 9, pendingCount: 0 }, { studentRef: S2, displayName: 'สมหญิง ขยัน', verifiedHours: null, pendingCount: 2 }] });
    expect((await hours(`?from=${D2}&to=${D2}`)).body.students[0]).toMatchObject({ verifiedHours: 3, pendingCount: 0 });
    expect((await hours('?from=2025-01-01&to=2025-12-31')).body.students).toEqual([]);
  });

  it('uses the current term when no range is given', async () => {
    const { terms } = (await t.call('T001', 'get', '/reference')).body;
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' });
    const term = terms.filter((x: { startsOn: string }) => x.startsOn <= today).at(-1) ?? terms[0];
    expect((await hours()).body).toMatchObject({ from: term.startsOn, to: term.endsOn });
    expect((await t.call(S1, 'get', '/me/hours')).body).toMatchObject({ from: term.startsOn, to: term.endsOn });
  });

  it('refuses a bad range and other roles', async () => {
    for (const q of ['?from=2026-13-01', '?from=2026-12-31&to=2026-12-01', '?to=x', '?from=2026-12-01&from=2026-12-02']) expect((await hours(q)).status, q).toBe(400);
    expect((await hours('', S1)).status).toBe(403);
    expect((await hours('', 'R001')).status).toBe(403);
  });

  it('limits a student\'s own hours to the range (P5-FR05.02)', async () => {
    await record(S1, D1, 6);
    await record(S1, D2, 3);
    const { body } = await t.call(S1, 'get', `/me/hours?from=${D1}&to=${D1}`);
    expect(body).toMatchObject({ from: D1, to: D1, totalHours: 6, pendingCount: 0, rows: [{ day: D1 }] });
    expect((await t.call(S1, 'get', '/me/hours?from=bad')).status).toBe(400);
  });
});
