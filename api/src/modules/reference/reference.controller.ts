import { Router } from 'express';
import type { ReferenceService } from './reference.service.js';

export function referenceRouter(reference: ReferenceService): Router {
  return Router().get('/', async (_req, res) => {
    res.json(await reference.get());
  });
}
