import express, { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { HttpError } from '../../http-error.js';
import { PartnerError } from '../../partner-error.js';
import type { Account } from '../access/account-source.js';
import type { Partner } from '../access/api-key.js';
import { envelopeFromFile, MAPPING_PROFILE } from './import.file.js';
import type { ImportService } from './import.service.js';

const MAX_BYTES = 10 * 1024 * 1024; // C4 Master
const partnerOf = (res: { locals: Record<string, unknown> }) => res.locals.partner as Partner | undefined;
const me = (res: { locals: Record<string, unknown> }) => res.locals.account as Account;

// Mounted under /api/v1/import-batches, before the 100 KB body limit of the other routes
export function importRouter(imports: ImportService): Router {
  const receive = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1, fields: 5, fieldSize: 200 }, defParamCharset: 'utf8' }).single('file');
  const file: RequestHandler = (req, res, next) => receive(req, res, (err: unknown) => {
    if (!(err instanceof multer.MulterError)) return next(err);
    next(err.code === 'LIMIT_FILE_SIZE' ? new PartnerError(413, 'ไฟล์นำเข้าต้องไม่เกิน 10 MB', 'LIMIT_EXCEEDED') : new PartnerError(422, 'แนบได้ครั้งละ 1 ไฟล์', 'PACK_INVALID'));
  });
  const router = Router();
  // Before the body is read: a user needs the import right
  router.use(async (_req, res, next) => {
    if (!partnerOf(res)) await imports.mustImport(me(res));
    next();
  });
  router.use(express.json({ limit: MAX_BYTES }));

  router.post('/', file, async (req, res) => {
    let body: unknown = req.body;
    if (req.is('multipart/form-data')) {
      const { interface_id: interfaceId, mapping_profile_id: profile } = (req.body ?? {}) as Record<string, string>;
      if (!req.file) throw new PartnerError(422, 'กรุณาเลือกไฟล์', 'PACK_INVALID', [{ field: 'file', message: 'ต้องมีค่า' }]);
      if (profile !== MAPPING_PROFILE) throw new PartnerError(422, 'ไม่รู้จักโปรไฟล์แปลงคอลัมน์', 'PACK_INVALID', [{ field: 'mapping_profile_id', message: `ต้องเป็น ${MAPPING_PROFILE}` }]);
      body = await envelopeFromFile(req.file, interfaceId);
    }
    const { created, receipt } = await imports.preview(body, partnerOf(res));
    res.status(created ? 201 : 200).json(receipt);
  });
  router.get('/:id', async (req, res) => {
    res.json(await imports.get(Number(req.params.id), partnerOf(res)));
  });
  router.post('/:id/commit', async (req, res) => {
    if (partnerOf(res)) throw new HttpError(403, 'API Key สร้างได้เฉพาะตัวอย่าง การยืนยันเป็นของผู้ใช้ที่มีสิทธิ์');
    res.json(await imports.commit(me(res).ref, Number(req.params.id), req.body?.checksum));
  });
  return router;
}
