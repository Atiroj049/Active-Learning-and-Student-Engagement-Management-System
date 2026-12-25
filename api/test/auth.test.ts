import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { SignJWT } from 'jose';
import { createApp } from '../src/app.js';
import type { Db } from '../src/db.js';
import { LocalAccountSource } from '../src/modules/access/local-account-source.js';
import { TEST_PASSWORD, testDb, testFiles } from './helpers.js';

const SECRET = 'test-secret-at-least-32-characters-long';
const ORIGIN = 'http://localhost:5175';
let db: Db;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  db = await testDb();
  app = createApp({ db, accountSource: new LocalAccountSource(db), jwtSecret: SECRET, webOrigin: ORIGIN, ...testFiles });
});
afterAll(() => db.end());

const login = (body: object) =>
  request(app).post('/api/v1/auth/login').set('Origin', ORIGIN).send(body);

describe('POST /api/v1/auth/login', () => {
  it('sets a 30-minute HttpOnly Secure SameSite=Lax session cookie', async () => {
    const res = await login({ ref: '6512345678', password: TEST_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ref: '6512345678', displayName: 'สมชาย ใจดี', role: 'student' });
    const cookie = res.headers['set-cookie'][0];
    expect(cookie).toMatch(/^p5_session=/);
    expect(cookie).toMatch(/Max-Age=1800/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Lax/);
  });

  it('returns 401 without a cookie for a wrong password', async () => {
    const res = await login({ ref: '6512345678', password: 'nope' });
    expect(res.status).toBe(401);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('returns 400 when fields are missing', async () => {
    expect((await login({ ref: '6512345678' })).status).toBe(400);
  });

  it('returns 403 for a request from another origin', async () => {
    const res = await request(app).post('/api/v1/auth/login').set('Origin', 'https://evil.example')
      .send({ ref: '6512345678', password: TEST_PASSWORD });
    expect(res.status).toBe(403);
  });
});

describe('login rate limit (SDD table 1, P5-CFR04)', () => {
  const ref = '6512345679';
  it('refuses even the right password after 5 wrong ones, for 5 minutes, and only for that ref', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      for (let i = 0; i < 5; i++) expect((await login({ ref, password: 'nope' })).status).toBe(401);
      const res = await login({ ref, password: TEST_PASSWORD });
      expect([res.status, res.body.code]).toEqual([429, 'LOGIN_RATE_LIMITED']);
      expect((await login({ ref: '6512345678', password: TEST_PASSWORD })).status).toBe(200);
      vi.setSystemTime(Date.now() + 5 * 60_000 + 1);
      expect((await login({ ref, password: TEST_PASSWORD })).status).toBe(200);
    } finally { vi.useRealTimers(); }
  });

  it('starts counting again after a successful login', async () => {
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 4; i++) expect((await login({ ref, password: 'nope' })).status).toBe(401);
      expect((await login({ ref, password: TEST_PASSWORD })).status).toBe(200);
    }
  });

  it('counts tries sent at the same moment, and treats an unknown ref the same way', async () => {
    const all = await Promise.all(Array.from({ length: 12 }, () => login({ ref: 'no-such-ref', password: 'nope' })));
    expect(all.filter((r) => r.status === 401)).toHaveLength(5);
    expect(all.filter((r) => r.status === 429)).toHaveLength(7);
  });
});

describe('GET /api/v1/auth/me', () => {
  it('returns the account for a valid session', async () => {
    const cookie = (await login({ ref: '6512345678', password: TEST_PASSWORD })).headers['set-cookie'];
    const res = await request(app).get('/api/v1/auth/me').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.ref).toBe('6512345678');
  });

  it('returns 401 without a session', async () => {
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
  });

  it('returns 401 for an expired token', async () => {
    const expired = await new SignJWT({ displayName: 'x', role: 'student' })
      .setProtectedHeader({ alg: 'HS256' }).setSubject('6512345678')
      .setIssuedAt(Math.floor(Date.now() / 1000) - 3600).setExpirationTime(Math.floor(Date.now() / 1000) - 1800)
      .sign(new TextEncoder().encode(SECRET));
    const res = await request(app).get('/api/v1/auth/me').set('Cookie', `p5_session=${expired}`);
    expect(res.status).toBe(401);
  });

  it('returns 401 for a token signed with another secret', async () => {
    const forged = await new SignJWT({ displayName: 'x', role: 'organizer' })
      .setProtectedHeader({ alg: 'HS256' }).setSubject('6512345678').setExpirationTime('30m')
      .sign(new TextEncoder().encode('another-secret-that-is-32-chars-long!'));
    const res = await request(app).get('/api/v1/auth/me').set('Cookie', `p5_session=${forged}`);
    expect(res.status).toBe(401);
  });
});

describe('POST /api/v1/auth/logout', () => {
  it('clears the session cookie', async () => {
    const res = await request(app).post('/api/v1/auth/logout').set('Origin', ORIGIN);
    expect(res.status).toBe(204);
    expect(res.headers['set-cookie'][0]).toMatch(/^p5_session=;.*Expires=Thu, 01 Jan 1970/);
  });
});
