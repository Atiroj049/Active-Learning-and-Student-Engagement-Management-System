import { Router } from 'express';
import type { Account } from '../access/account-source.js';
import { requireRole } from '../access/auth.middleware.js';
import type { ActivityService } from './activity.service.js';

export function activityRouter(activities: ActivityService): Router {
  const router = Router();
  const me = (res: { locals: Record<string, unknown> }) => (res.locals.account as Account).ref;

  router.get('/', async (req, res) => {
    res.json(await activities.list(req.query.mine === '1' ? me(res) : undefined));
  });

  router.get('/:id', async (req, res) => {
    res.json(await activities.get(Number(req.params.id), me(res)));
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
