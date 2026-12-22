import { Router } from 'express';
import { ACTIVITY_TYPES, COURSES, OUTCOME_VERSION, PLOS } from './reference.data.js';

export function referenceRouter(): Router {
  return Router().get('/', (_req, res) => {
    res.json({ version: OUTCOME_VERSION, activityTypes: ACTIVITY_TYPES, plos: PLOS, courses: COURSES });
  });
}
