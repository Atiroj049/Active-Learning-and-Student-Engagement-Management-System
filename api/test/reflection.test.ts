import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Db } from '../src/db.js';
import { createApp } from '../src/app.js';
import { LocalAccountSource } from '../src/modules/access/local-account-source.js';
import { TEST_PASSWORD, testDb, testFiles } from './helpers.js';

const ORIGIN = 'http://localhost:5175';
const S1 = '6512345678';
const S2 = '6512345679';
const DAYS = ['2025-01-16', '2025-01-17']; // the last day ends 16:00 Bangkok time
const OPEN = { opensAt: '2025-01-17T16:00:00+07:00', closesAt: '2099-01-25T23:59:00+07:00' };
const CLOSED = { opensAt: '2025-01-18T00:00:00+07:00', closesAt: '2025-01-25T23:59:00+07:00' };
const NOT_YET = { opensAt: '2099-01-18T00:00:00+07:00', closesAt: '2099-01-25T23:59:00+07:00' };
const QUESTIONS = ['ได้เรียนรู้อะไร', 'จะนำไปใช้อย่างไร', 'ควรปรับปรุงอะไร'];
const ANSWERS = ['Server Component', 'ทำโครงงาน', 'เพิ่มเวลาฝึก'];
let db: Db;
let app: ReturnType<typeof createApp>;
let id: number;
const cookies: Record<string, string[]> = {};

const call = (ref: string, method: 'get' | 'post' | 'put' | 'patch', url: string, body?: object) =>
  request(app)[method](`/api/v1${url}`).set('Origin', ORIGIN).set('Cookie', cookies[ref]).send(body);
const setup = (over: object = {}, by = 'T001') => call(by, 'put', `/activities/${id}/reflection`, { questions: QUESTIONS, ...OPEN, ...over });
const form = (ref: string) => call(ref, 'get', `/activities/${id}/reflection`);
const answer = (ref: string, answers: unknown = ANSWERS) => call(ref, 'put', `/activities/${id}/reflection/answer`, { answers });
const answersFor = (ref: string) => call(ref, 'get', `/activities/${id}/reflection/answers`);
const summary = (ref = 'T001') => call(ref, 'get', `/activities/${id}/summary`);
const outcome = (body: object, by = 'T001') => call(by, 'put', `/activities/${id}/outcome`, body);
const attend = (student: string, attended = true, day = DAYS[0]) =>
  call('T001', 'put', `/activities/${id}/attendance/${day}/${student}`, { attended, evidence: 'ใบลงชื่อ', hours: attended ? 6 : 0, reason: 'แก้ตามใบลงชื่อ' });
const activityBody = (over: object = {}) => ({
  name: 'ค่าย Next.js', goal: 'สร้างเว็บแอปได้', activityType: 'camp', location: 'SE-401', needsApproval: false,
  countsHours: true, hoursCriteriaSource: 'ประกาศ 2567 ข้อ 8', capacity: null,
  days: DAYS.map((day) => ({ day, startsAt: '09:00', endsAt: '16:00', maxHours: 6 })), outcomes: [], ...over,
});

beforeAll(async () => {
  db = await testDb();
  app = createApp({ db, accountSource: new LocalAccountSource(db), jwtSecret: 'test-secret-at-least-32-characters-long', webOrigin: ORIGIN, ...testFiles });
  for (const ref of ['T001', 'T002', 'R001', S1, S2]) {
    const res = await request(app).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ ref, password: TEST_PASSWORD });
    cookies[ref] = res.headers['set-cookie'] as unknown as string[];
  }
});
beforeEach(async () => {
  await db.query('TRUNCATE activities CASCADE');
  id = (await call('T001', 'post', '/activities', activityBody())).body.id;
  await call('T001', 'patch', `/activities/${id}/registration`, { open: true });
  await call(S1, 'post', `/activities/${id}/registrations`);
  await call(S2, 'post', `/activities/${id}/registrations`);
});
afterAll(() => db.end());

describe('setting the questions and the window (P5-FR04.01, P5-FR04.02)', () => {
  it('saves 3 trimmed questions and a window that the organizer can read back', async () => {
    const saved = await setup({ questions: [` ${QUESTIONS[0]} `, QUESTIONS[1], QUESTIONS[2]] });
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual({
      questionSetVersion: 1, questions: QUESTIONS, open: true,
      opensAt: new Date(OPEN.opensAt).toISOString(), closesAt: new Date(OPEN.closesAt).toISOString(),
    });
    expect((await form('T001')).body).toEqual(saved.body);
  });

  it('answers 404 before the questions are set', async () => {
    expect((await form('T001')).status).toBe(404);
    expect((await form(S1)).status).toBe(404);
  });

  it('makes a new version only when a question changes', async () => {
    await setup();
    expect((await setup(NOT_YET)).body).toMatchObject({ questionSetVersion: 1, open: false });
    expect((await setup({ questions: ['ใหม่', 'สอง', 'สาม'] })).body).toMatchObject({ questionSetVersion: 2, questions: ['ใหม่', 'สอง', 'สาม'] });
  });

  it.each([
    ['two questions', { questions: ['หนึ่ง', 'สอง'] }, 'questions'],
    ['a blank question', { questions: ['หนึ่ง', '  ', 'สาม'] }, 'questions.1'],
    ['a question over 500 characters', { questions: ['หนึ่ง', 'สอง', 'ก'.repeat(501)] }, 'questions.2'],
    ['opening before the last day ends', { opensAt: '2025-01-17T15:59:00+07:00' }, 'opensAt'],
    ['closing at the opening time', { closesAt: OPEN.opensAt }, 'closesAt'],
    ['a time without a zone', { opensAt: '2025-01-18T00:00:00' }, 'opensAt'],
    ['a missing closing time', { closesAt: undefined }, 'closesAt'],
  ])('rejects %s and names the field', async (_name, over, field) => {
    const res = await setup(over);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(res.body.errors)).toEqual([field]);
    expect((await form('T001')).status).toBe(404);
  });

  it('locks the questions, but not the window, once somebody has answered', async () => {
    await setup();
    await attend(S1);
    await answer(S1);
    const refused = await setup({ questions: ['ใหม่', 'สอง', 'สาม'] });
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('REFLECTION_HAS_ANSWERS');
    expect((await setup(CLOSED)).body).toMatchObject({ questionSetVersion: 1, questions: QUESTIONS, open: false });
  });

  it('keeps the questions locked when the only respondent is no longer an attendee', async () => {
    await setup();
    await attend(S1);
    await answer(S1);
    await attend(S1, false);
    expect((await setup({ questions: ['ใหม่', 'สอง', 'สาม'] })).status).toBe(409);
  });

  it('refuses to move the activity past the opening time', async () => {
    await setup();
    const moved = activityBody({ days: [{ day: '2025-01-20', startsAt: '09:00', endsAt: '16:00', maxHours: 6 }] });
    const res = await call('T001', 'put', `/activities/${id}`, moved);
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.errors)).toEqual(['days']);
    await setup({ opensAt: '2025-01-21T00:00:00+07:00' });
    expect((await call('T001', 'put', `/activities/${id}`, moved)).status).toBe(200);
  });
});

describe('answering (P5-FR04.03 to P5-FR04.06)', () => {
  beforeEach(async () => { await setup(); });

  it('lets a student who came on one of the days submit, then edit the same answer', async () => {
    await attend(S1, true, DAYS[0]);
    await attend(S1, false, DAYS[1]);
    expect((await form(S1)).body.myAnswer).toEqual({ studentRef: S1, displayName: 'สมชาย ใจดี', status: 'not_submitted', questionSetVersion: null, answers: null, updatedAt: null });
    const sent = await answer(S1);
    expect(sent.status).toBe(200);
    expect(sent.body).toEqual({ studentRef: S1, displayName: 'สมชาย ใจดี', status: 'submitted', questionSetVersion: 1, answers: ANSWERS, updatedAt: expect.any(String) });
    await answer(S1, ['แก้แล้ว', 'สอง', 'สาม']);
    expect((await form(S1)).body.myAnswer.answers).toEqual(['แก้แล้ว', 'สอง', 'สาม']);
    expect((await summary()).body.reflectionCount).toBe(1);
  });

  it('refuses a student who is registered but not recorded as attending', async () => {
    const pending = await answer(S1);
    expect(pending.status).toBe(403);
    expect(pending.body.code).toBe('REFLECTION_NOT_ELIGIBLE');
    await attend(S1, false);
    expect((await answer(S1)).status).toBe(403);
    expect((await form(S1)).body.myAnswer).toBeNull();
  });

  it.each([['two answers', ['ก', 'ข']], ['a blank answer', ['ก', ' ', 'ค']], ['an answer over 2,000 characters', ['ก', 'ข', 'ค'.repeat(2001)]], ['no answers', undefined]])(
    'refuses %s', async (_name, answers) => {
      await attend(S1);
      expect((await answer(S1, answers ?? null)).status).toBe(400);
      expect((await form(S1)).body.myAnswer.status).toBe('not_submitted');
    });

  it.each([['before it opens', NOT_YET], ['after it closes', CLOSED]])('refuses new and changed answers %s and returns the window', async (_name, window) => {
    await attend(S1);
    await attend(S2);
    await answer(S1);
    await setup(window);
    for (const ref of [S1, S2]) {
      const res = await answer(ref, ['x', 'y', 'z']);
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ code: 'REFLECTION_CLOSED', details: { opensAt: new Date(window.opensAt).toISOString(), closesAt: new Date(window.closesAt).toISOString() } });
    }
    expect((await form(S1)).body.myAnswer.answers).toEqual(ANSWERS);
  });

  it('shows the organizer one row per attendee', async () => {
    await attend(S1);
    await attend(S2);
    await answer(S2);
    expect((await answersFor('T001')).body).toMatchObject([
      { studentRef: S1, status: 'not_submitted', answers: null },
      { studentRef: S2, displayName: 'สมหญิง ขยัน', status: 'submitted', answers: ANSWERS },
    ]);
  });
});

describe('activity summary and outcome (P5-FR05.01, P5-FR05.04, P5-FR05.05)', () => {
  it('returns null, not 0, for what is not known yet', async () => {
    expect((await summary()).body).toEqual({
      activityId: id, countsHours: true, registeredCount: 2, attendedCount: null, reflectionCount: null, pendingCount: 4, totalVerifiedHours: null, outcome: null,
    });
    await setup(NOT_YET);
    expect((await summary()).body.reflectionCount).toBeNull();
    await setup();
    expect((await summary()).body.reflectionCount).toBe(0);
  });

  it('counts each student once per group', async () => {
    await setup();
    await attend(S1, true, DAYS[0]);
    await attend(S1, true, DAYS[1]);
    await attend(S2, false);
    await answer(S1);
    expect((await summary()).body).toMatchObject({ registeredCount: 2, attendedCount: 1, reflectionCount: 1, pendingCount: 1, totalVerifiedHours: 12 });
  });

  it('keeps but does not count or show the answer of a student changed to absent, and counts it again when changed back', async () => {
    await setup();
    await attend(S1);
    await answer(S1);
    await attend(S1, false);
    expect((await summary()).body).toMatchObject({ attendedCount: 0, reflectionCount: 0 });
    expect((await answersFor('T001')).body).toEqual([]);
    expect((await db.query('SELECT answer_1 FROM reflection_answers')).rows).toEqual([{ answer_1: ANSWERS[0] }]);
    await attend(S1);
    expect((await summary()).body.reflectionCount).toBe(1);
  });

  it('has no hours total when the activity does not count hours', async () => {
    id = (await call('T001', 'post', '/activities', activityBody({ countsHours: false }))).body.id;
    await call('T001', 'patch', `/activities/${id}/registration`, { open: true });
    await call(S1, 'post', `/activities/${id}/registrations`);
    await attend(S1);
    expect((await summary()).body).toMatchObject({ countsHours: false, attendedCount: 1, totalVerifiedHours: null });
  });

  it('saves the outcome and replaces it on the next save', async () => {
    const first = await outcome({ result: ' บรรลุ ', improvement: '', reflectionSummary: 'อยากฝึกเพิ่ม' });
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ result: 'บรรลุ', improvement: '', reflectionSummary: 'อยากฝึกเพิ่ม' });
    await outcome({ result: 'บรรลุบางส่วน', improvement: 'เพิ่มวัน' });
    expect((await summary()).body.outcome).toEqual({ result: 'บรรลุบางส่วน', improvement: 'เพิ่มวัน', reflectionSummary: null });
  });

  it.each([
    ['result', { result: ' ', improvement: 'x' }],
    ['improvement', { result: 'x' }],
    ['improvement', { result: 'x', improvement: 'ก'.repeat(2001) }],
    ['reflectionSummary', { result: 'x', improvement: '', reflectionSummary: 'ก'.repeat(2001) }],
  ])('refuses an invalid %s', async (field, body) => {
    const res = await outcome(body);
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.errors)).toEqual([field]);
  });
});

describe('who may use it (DR-02)', () => {
  it('keeps setup, answers, summary and outcome to the organizer of the activity', async () => {
    await setup();
    for (const ref of ['T002', 'R001', S1]) {
      expect((await setup({}, ref)).status).toBe(403);
      expect((await answersFor(ref)).status).toBe(403);
      expect((await summary(ref)).status).toBe(403);
      expect((await outcome({ result: 'x', improvement: '' }, ref)).status).toBe(403);
    }
    expect((await form('T002')).status).toBe(403);
    expect((await form('R001')).status).toBe(403);
    expect((await answer('T001')).status).toBe(403);
    expect((await form('T001')).body).not.toHaveProperty('myAnswer');
  });

  it('answers 404 for an unknown activity', async () => {
    id = 999999;
    for (const res of [await setup(), await form('T001'), await form(S1), await answersFor('T001'), await summary(), await answer(S1), await outcome({ result: 'x', improvement: '' })]) {
      expect(res.status).toBe(404);
    }
  });
});
