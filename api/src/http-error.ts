import type { ErrorRequestHandler } from 'express';

export class HttpError extends Error {
  constructor(public status: number, message: string, public errors?: Record<string, string>, public code?: string, public details?: object) {
    super(message);
  }
}

// openapi.yaml: every error carries a fixed `code`; these are the ones that depend only on the status
export const DEFAULT_CODES: Record<number, string> = { 400: 'VALIDATION_ERROR', 401: 'UNAUTHENTICATED', 403: 'FORBIDDEN', 404: 'NOT_FOUND' };

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ message: err.message, errors: err.errors, code: err.code ?? DEFAULT_CODES[err.status], details: err.details });
  if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ code: 'VALIDATION_ERROR', message: 'คำขอไม่ถูกต้อง' }); // e.g. broken JSON body
  if (err.code === '22021') return res.status(400).json({ code: 'VALIDATION_ERROR', message: 'ข้อความมีอักขระที่ระบบไม่รองรับ' }); // PostgreSQL: NUL in a text value
  console.error(err);
  res.status(500).json({ code: 'INTERNAL_ERROR', message: 'ระบบขัดข้อง กรุณาลองใหม่' });
};
