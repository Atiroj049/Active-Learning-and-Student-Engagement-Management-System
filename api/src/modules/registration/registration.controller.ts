import { Router } from 'express';
import type { Account } from '../access/account-source.js';
import { requireRole } from '../access/auth.middleware.js';
import type { RegistrationService } from './registration.service.js';

// Mounted under /api/v1/activities/:id
export function registrationRouter(registrations: RegistrationService): Router {
  const router = Router({ mergeParams: true });
  router.post('/registrations', requireRole('student'), async (req, res) => {
    await registrations.register(Number((req.params as { id?: string }).id), (res.locals.account as Account).ref);
    res.status(201).json({ registered: true });
  });
  router.get('/registrations', async (req, res) => {
    res.json(await registrations.list((res.locals.account as Account).ref, Number((req.params as { id?: string }).id)));
  });
  router.put('/pin', requireRole('student'), async (req, res) => {
    await registrations.pin((res.locals.account as Account).ref, Number((req.params as { id?: string }).id), true);
    res.status(204).end();
  });
  router.delete('/pin', requireRole('student'), async (req, res) => {
    await registrations.pin((res.locals.account as Account).ref, Number((req.params as { id?: string }).id), false);
    res.status(204).end();
  });
  return router;
}
