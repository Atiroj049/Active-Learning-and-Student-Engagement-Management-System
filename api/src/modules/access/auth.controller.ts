import { Router, type CookieOptions } from 'express';
import type { PrivacyRepository } from './privacy.repository.js';
import { AuthService, LOGIN_WAIT_MINUTES, SESSION_MINUTES } from './auth.service.js';

export const SESSION_COOKIE = 'p5_session';
const cookieOptions: CookieOptions = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' };

export function authRouter(auth: AuthService, privacy: PrivacyRepository): Router {
  const router = Router();

  router.post('/login', async (req, res) => {
    const { ref, password } = req.body ?? {};
    if (typeof ref !== 'string' || typeof password !== 'string' || !ref || !password) {
      return res.status(400).json({ code: 'VALIDATION_ERROR', message: 'กรุณากรอกรหัสอ้างอิงและรหัสผ่าน' });
    }
    const result = await auth.login(ref.trim(), password);
    if (result === 'wait') return res.status(429).json({ code: 'LOGIN_RATE_LIMITED', message: `เข้าสู่ระบบผิดหลายครั้ง กรุณารอ ${LOGIN_WAIT_MINUTES} นาทีแล้วลองใหม่` });
    if (!result) return res.status(401).json({ code: 'INVALID_CREDENTIALS', message: 'รหัสอ้างอิงหรือรหัสผ่านไม่ถูกต้อง' });
    res.cookie(SESSION_COOKIE, result.token, { ...cookieOptions, maxAge: SESSION_MINUTES * 60_000 });
    res.json(result.account);
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie(SESSION_COOKIE, cookieOptions).status(204).end();
  });

  router.get('/me', async (req, res) => {
    const account = await auth.verify(req.cookies?.[SESSION_COOKIE] ?? '');
    if (!account) return res.status(401).json({ code: 'UNAUTHENTICATED', message: 'กรุณาเข้าสู่ระบบ' });
    res.json({ ...account, ...(await privacy.status(account.ref)) });
  });

  return router;
}
