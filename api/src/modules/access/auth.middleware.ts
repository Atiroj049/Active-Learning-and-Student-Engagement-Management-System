import type { RequestHandler } from 'express';
import { HttpError } from '../../http-error.js';
import type { Account, Role } from './account-source.js';
import { SESSION_COOKIE } from './auth.controller.js';
import type { ApiKeys } from './api-key.js';
import type { AuthService } from './auth.service.js';

// Puts the signed-in account in res.locals.account, or answers 401.
export function requireAuth(auth: AuthService): RequestHandler {
  return async (req, res, next) => {
    const account = await auth.verify(req.cookies?.[SESSION_COOKIE] ?? '');
    if (!account) throw new HttpError(401, 'กรุณาเข้าสู่ระบบ');
    res.locals.account = account;
    next();
  };
}

// /import-batches and /exports: a partner's X-API-Key (res.locals.partner), or a signed-in user when no key is sent
export function apiKeyOrSession(keys: ApiKeys, auth: AuthService): RequestHandler {
  const session = requireAuth(auth);
  return async (req, res, next) => {
    const key = req.get('X-API-Key');
    if (key === undefined) return session(req, res, next);
    res.locals.partner = await keys.verify(key);
    next();
  };
}

export function requireRole(role: Role): RequestHandler {
  return (_req, res, next) => {
    if ((res.locals.account as Account).role !== role) throw new HttpError(403, 'ไม่มีสิทธิ์ทำรายการนี้');
    next();
  };
}
