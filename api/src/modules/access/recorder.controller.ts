import { Router } from 'express';
import type { Account } from './account-source.js';
import type { RecorderService } from './recorder.service.js';

const me = (res: { locals: Record<string, unknown> }) => (res.locals.account as Account).ref;
const activityId = (req: { params: unknown }) => Number((req.params as { id?: string }).id);

// Mounted under /api/v1/activities/:id
export function recorderRouter(recorders: RecorderService): Router {
  const router = Router({ mergeParams: true });
  router.get('/recorders', async (req, res) => {
    res.json(await recorders.list(me(res), activityId(req)));
  });
  router.put('/recorders/:accountRef', async (req, res) => {
    res.json(await recorders.grant(me(res), activityId(req), req.params.accountRef));
  });
  router.delete('/recorders/:accountRef', async (req, res) => {
    await recorders.revoke(me(res), activityId(req), req.params.accountRef);
    res.status(204).end();
  });
  return router;
}
