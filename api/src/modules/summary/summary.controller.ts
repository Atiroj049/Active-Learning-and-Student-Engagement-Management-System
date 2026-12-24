import { Router } from 'express';
import type { Account } from '../access/account-source.js';
import type { SummaryService } from './summary.service.js';

const me = (res: { locals: Record<string, unknown> }) => res.locals.account as Account;
const activityId = (req: { params: unknown }) => Number((req.params as { id?: string }).id);

// Mounted under /api/v1/activities/:id
export function summaryRouter(summary: SummaryService): Router {
  const router = Router({ mergeParams: true });
  router.get('/summary', async (req, res) => {
    res.json(await summary.get(me(res), activityId(req)));
  });
  router.put('/outcome', async (req, res) => {
    res.json(await summary.setOutcome(me(res).ref, activityId(req), req.body));
  });
  return router;
}
