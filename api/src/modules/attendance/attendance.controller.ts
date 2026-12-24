import { Router } from 'express';
import type { Account } from '../access/account-source.js';
import { requireRole } from '../access/auth.middleware.js';
import type { AttendanceService } from './attendance.service.js';

const me = (res: { locals: Record<string, unknown> }) => (res.locals.account as Account).ref;

// Mounted under /api/v1/activities/:id
export function attendanceRouter(attendance: AttendanceService, eticket: boolean): Router {
  const router = Router({ mergeParams: true });
  router.get('/attendance', async (req, res) => {
    res.json(await attendance.sheet(me(res), Number((req.params as { id?: string }).id), String(req.query.day ?? '')));
  });
  router.get('/attendance/history', async (req, res) => {
    const { studentRef } = req.query;
    res.json(await attendance.history(me(res), Number((req.params as { id?: string }).id), typeof studentRef === 'string' ? studentRef : undefined));
  });
  router.put('/attendance/:day/:studentRef', async (req, res) => {
    await attendance.record(me(res), Number((req.params as { id?: string }).id), req.params.day, req.params.studentRef, req.body);
    res.json({ saved: true });
  });
  if (!eticket) return router; // CR-8 is deferred: scan and ticket routes answer 404 unless turned on
  router.post('/attendance/:day/scan', async (req, res) => {
    const out = await attendance.scan(me(res), Number((req.params as { id?: string }).id), req.params.day, req.body?.token);
    res.status(out.result === 'checked_in' ? 201 : 200).json(out);
  });
  router.delete('/attendance/:day/:studentRef/scan', async (req, res) => {
    await attendance.undoScan(me(res), Number((req.params as { id?: string }).id), req.params.day, req.params.studentRef);
    res.status(204).end();
  });
  router.get('/ticket', requireRole('student'), async (req, res) => {
    res.json(await attendance.ticket(me(res), Number((req.params as { id?: string }).id)));
  });
  return router;
}

// Mounted under /api/v1/me
export function myHoursRouter(attendance: AttendanceService): Router {
  return Router().get('/hours', requireRole('student'), async (req, res) => {
    res.json(await attendance.myHours(me(res), req.query));
  });
}

// Mounted under /api/v1/summary
export function hoursSummaryRouter(attendance: AttendanceService): Router {
  return Router().get('/hours', requireRole('organizer'), async (req, res) => {
    res.json(await attendance.hoursByStudent(me(res), req.query));
  });
}
