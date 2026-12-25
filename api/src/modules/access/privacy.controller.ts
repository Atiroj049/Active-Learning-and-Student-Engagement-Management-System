import { Router } from 'express';
import { HttpError } from '../../http-error.js';
import type { Account } from './account-source.js';
import type { PrivacyRepository } from './privacy.repository.js';

const me = (res: { locals: Record<string, unknown> }) => (res.locals.account as Account).ref;

// Mounted under /api/v1/privacy-notice, open before the notice is acknowledged
export function privacyRouter(privacy: PrivacyRepository): Router {
  const router = Router();
  router.get('/', async (_req, res) => {
    const notice = await privacy.current(me(res));
    res.json({ ...notice, acknowledged: notice.acknowledgedAt !== null });
  });
  router.post('/acknowledgements', async (req, res) => {
    const version: unknown = req.body?.noticeVersion;
    if (typeof version !== 'string' || !version) throw new HttpError(400, 'ต้องระบุรุ่นของประกาศที่อ่าน', { noticeVersion: 'ต้องมีค่า' });
    const saved = await privacy.acknowledge(me(res), version);
    if (!saved) throw new HttpError(409, 'ประกาศมีรุ่นใหม่ กรุณาอ่านอีกครั้ง', undefined, 'PRIVACY_NOTICE_OUTDATED');
    res.status(201).json(saved);
  });
  return router;
}
