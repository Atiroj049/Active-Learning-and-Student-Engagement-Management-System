import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { HttpError } from '../../http-error.js';
import type { Account } from '../access/account-source.js';
import type { PosterService } from './poster.service.js';

const me = (res: { locals: Record<string, unknown> }) => res.locals.account as Account;
const activityId = (req: { params: unknown }) => Number((req.params as { id?: string }).id);

// Mounted under /api/v1/activities/:id
export function posterRouter(posters: PosterService, maxBytes: number): Router {
  const receive = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxBytes, files: 1, fields: 1, fieldSize: 4096 } }).single('file');
  const ownerOnly: RequestHandler = async (req, res, next) => {
    await posters.mustOwn(me(res).ref, activityId(req)); // before the body is read
    next();
  };
  const upload: RequestHandler = (req, res, next) => receive(req, res, (err: unknown) => {
    if (!(err instanceof multer.MulterError)) return next(err);
    next(err.code === 'LIMIT_FILE_SIZE'
      ? new HttpError(413, `โปสเตอร์ต้องไม่เกิน ${maxBytes / 1024 / 1024} MB`, undefined, 'FILE_TOO_LARGE')
      : new HttpError(400, 'คำขอไม่ถูกต้อง: แนบได้ 1 ภาพ พร้อมคำอธิบายภาพ'));
  });
  const router = Router({ mergeParams: true });
  router.get('/poster', async (req, res, next) => {
    const { key, mimeType } = await posters.open(me(res), activityId(req));
    const headers = { 'Content-Type': mimeType, 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff' };
    res.sendFile(key, { root: posters.privateDir, headers }, (err) => {
      if (err && !res.headersSent) next(new Error(`poster of activity ${activityId(req)} cannot be read`, { cause: err }));
    });
  });
  router.put('/poster', ownerOnly, upload, async (req, res) => {
    await posters.set(activityId(req), req.file?.buffer, req.body?.alt);
    res.status(204).end();
  });
  router.delete('/poster', async (req, res) => {
    await posters.remove(me(res).ref, activityId(req));
    res.status(204).end();
  });
  return router;
}
