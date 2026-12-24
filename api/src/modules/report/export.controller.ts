import { Router } from 'express';
import type { Account } from '../access/account-source.js';
import { mustHaveScope, type Partner } from '../access/api-key.js';
import { HttpError } from '../../http-error.js';
import type { EvidencePackService } from './evidence-pack.service.js';

const SCOPE = 'exports:read:activity_evidence';

// Mounted under /api/v1/exports, for a partner's API key or the organizer's session
export function exportRouter(packs: EvidencePackService): Router {
  const router = Router();
  router.get('/activity_evidence', async (req, res) => {
    const partner = res.locals.partner as Partner | undefined;
    if (!partner) throw new HttpError(401, 'ต้องใช้ API Key', undefined, 'API_KEY_INVALID');
    mustHaveScope(partner, SCOPE);
    res.json(await packs.pull(req.query));
  });
  router.get('/activity_evidence/:batchId', async (req, res) => {
    const partner = res.locals.partner as Partner | undefined;
    if (partner) mustHaveScope(partner, SCOPE);
    const pack = await packs.batch(partner ? null : (res.locals.account as Account).ref, req.params.batchId);
    res.set('Cache-Control', 'private, no-store').vary('Accept');
    if (req.accepts(['application/json', 'application/zip']) !== 'application/zip') return res.json(pack.envelope);
    res.attachment(`${pack.batchId}.zip`).send(Buffer.from(await packs.zip(pack)));
  });
  return router;
}
