import { readdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Db } from '../src/db.js';
import { createApp } from '../src/app.js';
import { LocalAccountSource } from '../src/modules/access/local-account-source.js';
import { TEST_PASSWORD, testDb, testFiles } from './helpers.js';

const ORIGIN = 'http://localhost:5175';
const MB = 1024 * 1024;
const PDF = Buffer.from('%PDF-1.7\nsign-in sheet\n%%EOF');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('pixels')]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('pixels')]);
const { filesDir } = testFiles;
let db: Db;
let app: ReturnType<typeof createApp>;
let id: number;
const cookies: Record<string, string[]> = {};

const stored = (dir: 'private' | 'quarantine') => readdirSync(path.join(filesDir, dir));
const upload = (ref: string, file: Buffer, name: string, activityId = id) =>
  request(app).post(`/api/v1/activities/${activityId}/evidence`).set('Origin', ORIGIN).set('Cookie', cookies[ref]).attach('file', file, name);
const get = (ref: string, url: string) => request(app).get(`/api/v1${url}`).set('Cookie', cookies[ref]);

beforeAll(async () => {
  db = await testDb();
  app = createApp({ db, accountSource: new LocalAccountSource(db), jwtSecret: 'test-secret-at-least-32-characters-long', webOrigin: ORIGIN, ...testFiles });
  for (const ref of ['T001', 'T002', '6512345678']) {
    const res = await request(app).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ ref, password: TEST_PASSWORD });
    cookies[ref] = res.headers['set-cookie'] as unknown as string[];
  }
});
beforeEach(async () => {
  await db.query('TRUNCATE activities CASCADE');
  for (const f of stored('private')) rmSync(path.join(filesDir, 'private', f));
  const res = await request(app).post('/api/v1/activities').set('Origin', ORIGIN).set('Cookie', cookies.T001).send({
    name: 'ค่าย Next.js', goal: 'สร้างเว็บแอปได้', activityType: 'camp', location: 'SE-401', needsApproval: false,
    countsHours: false, capacity: null, days: [{ day: '2027-01-16', startsAt: '09:00', endsAt: '16:00' }], outcomes: [],
  });
  id = res.body.id;
});
afterAll(async () => {
  await db.end();
  rmSync(filesDir, { recursive: true });
});

describe('POST /api/v1/activities/:id/evidence', () => {
  it('stores a PDF for the activity and lists it (P5-FR06.01, P5-CFR02.02)', async () => {
    const res = await upload('T001', PDF, 'ใบลงชื่อเข้าร่วม.pdf').field('note', ' วันที่ 1 ');
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      activityId: id, name: 'ใบลงชื่อเข้าร่วม.pdf', mimeType: 'application/pdf', size: PDF.length, version: 1,
      sha256: createHash('sha256').update(PDF).digest('hex'), note: 'วันที่ 1', uploadedBy: 'T001',
    });
    expect(res.body).not.toHaveProperty('storageKey');
    const list = await get('T001', `/activities/${id}/evidence`);
    expect(list.status).toBe(200);
    expect(list.body).toEqual([res.body]);
    expect(stored('private')).toHaveLength(1);
    expect(stored('quarantine')).toEqual([]);
  });

  it.each([['photo.PNG', PNG, 'image/png'], ['photo.jpg', JPG, 'image/jpeg'], ['photo.jpeg', JPG, 'image/jpeg']])('accepts %s', async (name, body, mimeType) => {
    const res = await upload('T001', body, name);
    expect(res.status).toBe(201);
    expect(res.body.mimeType).toBe(mimeType);
  });

  it.each([
    ['a program renamed to .pdf', Buffer.from('MZ\x90\x00program'), 'form.pdf'],
    ['an empty file', Buffer.alloc(0), 'empty.pdf'],
    ['a PDF named .html', PDF, 'page.html'],
    ['a PNG named .jpg', PNG, 'photo.jpg'],
  ])('refuses %s and keeps nothing (P5-CFR02.01)', async (_what, body, name) => {
    const res = await upload('T001', body, name);
    expect(res.status).toBe(415);
    expect(res.body.code).toBe('FILE_TYPE_NOT_ALLOWED');
    expect([...stored('private'), ...stored('quarantine')]).toEqual([]);
    expect((await get('T001', `/activities/${id}/evidence`)).body).toEqual([]);
  });

  it('takes exactly 20 MB and refuses one byte more (P5-CFR02.01, CR-18)', async () => {
    const full = Buffer.alloc(20 * MB);
    PDF.copy(full);
    expect((await upload('T001', full, 'full.pdf')).status).toBe(201);
    const res = await upload('T001', Buffer.concat([full, Buffer.from('x')]), 'over.pdf');
    expect(res.status).toBe(413);
    expect(res.body).toMatchObject({ code: 'FILE_TOO_LARGE', message: 'ไฟล์ต้องไม่เกิน 20 MB' });
    expect(stored('private')).toHaveLength(1);
    expect(stored('quarantine')).toEqual([]);
  });

  it('numbers versions of the same name, even when uploads arrive together', async () => {
    const all = await Promise.all([1, 2, 3].map(() => upload('T001', PDF, 'a.pdf')));
    expect(all.map((r) => r.status)).toEqual([201, 201, 201]);
    expect(all.map((r) => r.body.version).sort()).toEqual([1, 2, 3]);
  });

  it('answers 400 without a file, with a second file, and with a note over 200 characters', async () => {
    const none = await request(app).post(`/api/v1/activities/${id}/evidence`).set('Origin', ORIGIN).set('Cookie', cookies.T001).field('note', 'x');
    expect(none.status).toBe(400);
    expect(none.body.errors).toHaveProperty('file');
    expect((await upload('T001', PDF, 'a.pdf').attach('file', PDF, 'b.pdf')).status).toBe(400);
    const long = await upload('T001', PDF, 'a.pdf').field('note', 'ก'.repeat(201));
    expect(long.status).toBe(400);
    expect(long.body.errors).toHaveProperty('note');
    expect([...stored('private'), ...stored('quarantine')]).toEqual([]);
  });

  it('lets only the responsible organizer upload (DR-02)', async () => {
    expect((await upload('T002', PDF, 'a.pdf')).status).toBe(403);
    expect((await upload('6512345678', PDF, 'a.pdf')).status).toBe(403);
    expect((await upload('T001', PDF, 'a.pdf', 999999)).status).toBe(404);
    expect([...stored('private'), ...stored('quarantine')]).toEqual([]);
  });
});

describe('opening evidence (P5-CFR02.03)', () => {
  it('sends the same bytes to the organizer as a private attachment', async () => {
    const { body } = await upload('T001', PDF, 'ใบลงชื่อ.pdf');
    const res = await get('T001', `/evidence/${body.id}`).buffer(true).parse((r, done) => {
      const parts: Buffer[] = [];
      r.on('data', (d) => parts.push(d)).on('end', () => done(null, Buffer.concat(parts)));
    });
    expect(res.status).toBe(200);
    expect(res.body.equals(PDF)).toBe(true);
    expect(res.headers['content-type']).toBe('application/octet-stream');
    expect(res.headers['content-disposition']).toContain(`filename*=UTF-8''${encodeURIComponent('ใบลงชื่อ.pdf')}`);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('refuses everyone else, even with the direct link', async () => {
    const { body } = await upload('T001', PDF, 'a.pdf');
    for (const ref of ['T002', '6512345678']) {
      expect((await get(ref, `/evidence/${body.id}`)).status).toBe(403);
      expect((await get(ref, `/activities/${id}/evidence`)).status).toBe(403);
    }
    expect((await request(app).get(`/api/v1/evidence/${body.id}`)).status).toBe(401);
    expect((await get('T001', '/evidence/999999')).status).toBe(404);
    expect((await get('T001', '/evidence/abc')).status).toBe(404);
  });
});
