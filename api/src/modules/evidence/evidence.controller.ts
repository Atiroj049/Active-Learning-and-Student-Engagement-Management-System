import { randomUUID } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { HttpError } from '../../http-error.js';
import type { Account } from '../access/account-source.js';
import type { EvidenceService } from './evidence.service.js';

const me = (res: { locals: Record<string, unknown> }) => (res.locals.account as Account).ref;
const activityId = (req: { params: unknown }) => Number((req.params as { id?: string }).id);

// Mounted under /api/v1/activities/:id
export function activityEvidenceRouter(evidence: EvidenceService, maxBytes: number): Router {
  const receive = multer({
    storage: multer.diskStorage({ destination: evidence.quarantineDir, filename: (_req, _file, cb) => cb(null, randomUUID()) }),
    limits: { fileSize: maxBytes, files: 1, fields: 1, fieldSize: 4096 },
    defParamCharset: 'utf8', // Thai file names
  }).single('file');
  // Checked before the body is read, so nobody else can write to the disk
  const ownerOnly: RequestHandler = async (req, res, next) => {
    await evidence.mustOwn(me(res), activityId(req));
    next();
  };
  const upload: RequestHandler = (req, res, next) => receive(req, res, (err: unknown) => {
    if (!(err instanceof multer.MulterError)) return next(err);
    next(err.code === 'LIMIT_FILE_SIZE'
      ? new HttpError(413, `ไฟล์ต้องไม่เกิน ${maxBytes / 1024 / 1024} MB`, undefined, 'FILE_TOO_LARGE')
      : new HttpError(400, 'คำขอไม่ถูกต้อง: แนบได้ครั้งละ 1 ไฟล์ พร้อมคำอธิบายไม่เกิน 200 ตัวอักษร', undefined, 'VALIDATION_ERROR'));
  });

  const router = Router({ mergeParams: true });
  router.get('/evidence', async (req, res) => {
    res.json(await evidence.list(me(res), activityId(req)));
  });
  router.post('/evidence', ownerOnly, upload, async (req, res) => {
    res.status(201).json(await evidence.add(me(res), activityId(req), req.file, req.body?.note));
  });
  return router;
}

// Mounted under /api/v1/evidence
export function evidenceRouter(evidence: EvidenceService): Router {
  return Router().get('/:fileId', async (req, res, next) => {
    const file = await evidence.open(me(res), Number(req.params.fileId));
    const headers = { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
    res.download(file.storageKey, file.name, { root: evidence.privateDir, headers }, (err) => {
      // A row without its file is our fault (e.g. a partial restore), not a bad request
      if (err && !res.headersSent) next(new Error(`evidence file ${req.params.fileId} cannot be read`, { cause: err }));
    });
  });
}
