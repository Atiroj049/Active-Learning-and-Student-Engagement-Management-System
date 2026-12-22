import type { ErrorRequestHandler } from 'express';

export class HttpError extends Error {
  constructor(public status: number, message: string, public errors?: Record<string, string>, public code?: string) {
    super(message);
  }
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ message: err.message, errors: err.errors, code: err.code });
  if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ message: 'คำขอไม่ถูกต้อง' }); // e.g. broken JSON body
  console.error(err);
  res.status(500).json({ message: 'ระบบขัดข้อง กรุณาลองใหม่' });
};
