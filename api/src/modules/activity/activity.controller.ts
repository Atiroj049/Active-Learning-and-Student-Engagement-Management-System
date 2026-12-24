import { Router } from 'express';
import type { Account } from '../access/account-source.js';
import { requireRole } from '../access/auth.middleware.js';
import { parseSearch } from './activity.search.js';
import type { ActivityService } from './activity.service.js';

export function activityRouter(activities: ActivityService): Router {
  const router = Router();
  const account = (res: { locals: Record<string, unknown> }) => res.locals.account as Account;
  const me = (res: { locals: Record<string, unknown> }) => account(res).ref;

  router.get('/', async (req, res) => {
    res.json(await activities.list(account(res), { mine: req.query.mine === '1', recording: req.query.recording === '1' }, parseSearch(req.query)));
  });

  router.get('/:id', async (req, res) => {
    res.json(await activities.get(Number(req.params.id), account(res)));
  });

  router.post('/', requireRole('organizer'), async (req, res) => {
    res.status(201).json({ id: await activities.create(me(res), req.body) });
  });

  router.put('/:id', requireRole('organizer'), async (req, res) => {
    await activities.update(me(res), Number(req.params.id), req.body);
    res.json({ id: Number(req.params.id) });
  });

  router.patch('/:id/registration', requireRole('organizer'), async (req, res) => {
    await activities.setRegistrationOpen(me(res), Number(req.params.id), req.body?.open);
    res.json({ registrationOpen: req.body.open });
  });

  return router;
}
