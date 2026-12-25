import { Router } from 'express';
import type { Account } from '../access/account-source.js';
import { requireRole } from '../access/auth.middleware.js';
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

// Mounted under /api/v1/me
export function myHoursRouter(summary: SummaryService): Router {
  return Router().get('/hours', requireRole('student'), async (req, res) => {
    res.json(await summary.myHours(me(res).ref, req.query));
  });
}

// Mounted under /api/v1/summary
export function hoursSummaryRouter(summary: SummaryService): Router {
  return Router().get('/hours', requireRole('organizer'), async (req, res) => {
    res.json(await summary.hoursByStudent(me(res).ref, req.query));
  });
}
