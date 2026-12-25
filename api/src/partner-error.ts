import { randomUUID } from 'node:crypto';
import type { ErrorRequestHandler } from 'express';
import { DEFAULT_CODES, HttpError } from './http-error.js';

export type RowError = { row?: number; field: string; message: string };

export class PartnerError extends HttpError {
  constructor(status: number, message: string, code: string, public rows: RowError[] = []) {
    super(status, message, undefined, code);
  }
}

// C4 Master error shape, for /import-batches and /exports only (openapi: PartnerError)
export const partnerErrors: ErrorRequestHandler = (err, _req, res, _next) => {
  const request_id = `req-${randomUUID().slice(0, 8)}`;
  if (err instanceof HttpError) {
    const errors = err instanceof PartnerError && err.rows.length ? err.rows : undefined;
    return res.status(err.status).json({ code: err.code ?? DEFAULT_CODES[err.status], message: err.message, request_id, errors });
  }
  if (err.type === 'entity.too.large') return res.status(413).json({ code: 'LIMIT_EXCEEDED', message: 'แพ็กต้องไม่เกิน 10 MB', request_id });
  if (err.status >= 400 && err.status < 500) return res.status(422).json({ code: 'PACK_INVALID', message: 'อ่านคำขอไม่ได้ ต้องเป็น JSON ที่ถูกต้อง', request_id });
  console.error(request_id, err);
  res.status(500).json({ code: 'INTERNAL_ERROR', message: 'ระบบขัดข้อง กรุณาลองใหม่', request_id });
};
