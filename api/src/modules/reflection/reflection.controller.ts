import { Router } from 'express';
import type { Account } from '../access/account-source.js';
import { requireRole } from '../access/auth.middleware.js';
import type { ReflectionService } from './reflection.service.js';

const me = (res: { locals: Record<string, unknown> }) => res.locals.account as Account;
const activityId = (req: { params: unknown }) => Number((req.params as { id?: string }).id);

// Mounted under /api/v1/activities/:id
export function reflectionRouter(reflection: ReflectionService): Router {
  const router = Router({ mergeParams: true });
  router.get('/reflection', async (req, res) => {
    res.json(await reflection.form(me(res), activityId(req)));
  });
  router.put('/reflection', async (req, res) => {
    res.json(await reflection.setup(me(res).ref, activityId(req), req.body));
  });
  router.put('/reflection/answer', requireRole('student'), async (req, res) => {
    res.json(await reflection.answer(me(res), activityId(req), req.body));
  });
  router.get('/reflection/answers', async (req, res) => {
    res.json(await reflection.answers(me(res).ref, activityId(req)));
  });
  return router;
}
