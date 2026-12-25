import type { RequestHandler } from 'express';
import type { Account, Role } from './account-source.js';
import { SESSION_COOKIE } from './auth.controller.js';
import type { AuthService } from './auth.service.js';

// Puts the signed-in account in res.locals.account, or answers 401.
export function requireAuth(auth: AuthService): RequestHandler {
  return async (req, res, next) => {
    const account = await auth.verify(req.cookies?.[SESSION_COOKIE] ?? '');
    if (!account) return res.status(401).json({ code: 'UNAUTHENTICATED', message: 'กรุณาเข้าสู่ระบบ' });
    res.locals.account = account;
    next();
  };
}

export function requireRole(role: Role): RequestHandler {
  return (_req, res, next) => {
    if ((res.locals.account as Account).role !== role) return res.status(403).json({ code: 'FORBIDDEN', message: 'ไม่มีสิทธิ์ทำรายการนี้' });
    next();
  };
}
