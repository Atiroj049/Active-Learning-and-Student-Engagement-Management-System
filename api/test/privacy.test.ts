import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { publishNotice } from '../src/modules/access/privacy.repository.js';
import { ORIGIN, testClient } from './helpers.js';

const S1 = '6512345678';
let t: Awaited<ReturnType<typeof testClient>>;
let version: string;

beforeAll(async () => { t = await testClient(); });
beforeEach(async () => {
  await t.db.query('TRUNCATE privacy_acknowledgements');
  version = (await t.call(S1, 'get', '/privacy-notice')).body.version;
});
afterAll(async () => {
  await t.db.query(`DELETE FROM privacy_acknowledgements; DELETE FROM privacy_notices WHERE version LIKE 'test-%'; UPDATE privacy_notices SET is_current = true WHERE version = '0.1-ร่าง'`);
  await t.db.end();
});

describe('privacy notice (DR-07 to DR-09)', () => {
  it('lets nobody use the rest of the system before acknowledging', async () => {
    for (const [ref, url] of [[S1, '/activities'], [S1, '/me/hours'], ['T001', '/reference'], ['T001', '/activities/1/summary'], ['R001', '/activities'], ['T001', '/import-batches/1']] as const) {
      const res = await t.call(ref, 'get', url);
      expect(res.status, url).toBe(403);
      expect(res.body.code).toBe('PRIVACY_NOTICE_REQUIRED');
    }
    expect((await t.call('T001', 'post', '/activities', {})).body.code).toBe('PRIVACY_NOTICE_REQUIRED');
  });

  it('still allows reading the notice, asking who I am and signing out', async () => {
    expect((await t.call(S1, 'get', '/auth/me')).body).toEqual({ ref: S1, displayName: 'สมชาย ใจดี', role: 'student', privacyNoticeAcknowledged: false, canImport: false });
    const notice = await t.call(S1, 'get', '/privacy-notice');
    expect(notice.status).toBe(200);
    expect(notice.body).toEqual({ version, effectiveDate: '2026-12-24', content: expect.stringContaining('4 ปี'), acknowledged: false, acknowledgedAt: null });
    expect((await t.call(S1, 'post', '/auth/logout')).status).toBe(204);
    expect((await request(t.app).get('/api/v1/privacy-notice')).status).toBe(401);
  });

  it('marks what is not decided yet instead of making it up (TBD-06)', async () => {
    const { content } = (await t.call(S1, 'get', '/privacy-notice')).body;
    expect(content).toContain('ฉบับร่าง');
    expect(content).toContain('ผู้รับผิดชอบข้อมูล: รอระบุ (TBD-06)');
  });

  it('opens the system after acknowledging, and a repeat changes nothing', async () => {
    const res = await t.call(S1, 'post', '/privacy-notice/acknowledgements', { noticeVersion: version });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ userRef: S1, noticeVersion: version, acknowledgedAt: expect.any(String) });
    expect((await t.call(S1, 'get', '/activities')).status).toBe(200);
    expect((await t.call(S1, 'get', '/auth/me')).body.privacyNoticeAcknowledged).toBe(true);
    expect((await t.call('T001', 'get', '/activities')).status).toBe(403); // only this account
    expect((await t.call(S1, 'post', '/privacy-notice/acknowledgements', { noticeVersion: version })).body).toEqual(res.body);
    expect((await t.call(S1, 'get', '/privacy-notice')).body).toMatchObject({ acknowledged: true, acknowledgedAt: res.body.acknowledgedAt });
  });

  it('asks again when a new version is published, and refuses the old one', async () => {
    await t.call(S1, 'post', '/privacy-notice/acknowledgements', { noticeVersion: version });
    await publishNotice(t.db, { version: 'test-1', content: 'ประกาศรุ่นทดสอบ', effectiveDate: '2027-01-01' });
    expect((await t.call(S1, 'get', '/activities')).body.code).toBe('PRIVACY_NOTICE_REQUIRED');
    const old = await t.call(S1, 'post', '/privacy-notice/acknowledgements', { noticeVersion: version });
    expect(old.status).toBe(409);
    expect(old.body.code).toBe('PRIVACY_NOTICE_OUTDATED');
    expect((await t.call(S1, 'post', '/privacy-notice/acknowledgements', { noticeVersion: 'test-1' })).status).toBe(201);
    expect((await t.call(S1, 'get', '/activities')).status).toBe(200);
  });

  it('needs a version', async () => {
    expect((await t.call(S1, 'post', '/privacy-notice/acknowledgements', {})).status).toBe(400);
    expect((await request(t.app).post('/api/v1/privacy-notice/acknowledgements').set('Origin', ORIGIN).send({ noticeVersion: version })).status).toBe(401);
  });
});
