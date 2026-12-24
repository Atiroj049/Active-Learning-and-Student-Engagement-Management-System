import { Router } from 'express';
import type { Account } from '../access/account-source.js';
import type { RetentionService } from './retention.service.js';

// Mounted under /api/v1/activities/:id
export function retentionRouter(retention: RetentionService): Router {
  return Router({ mergeParams: true }).delete('/personal-data', async (req, res) => {
    res.json(await retention.purge((res.locals.account as Account).ref, Number((req.params as { id?: string }).id)));
  });
}
