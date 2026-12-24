import { Router } from 'express';
import type { Account } from '../access/account-source.js';
import { reportPdf } from './report.pdf.js';
import type { EvidencePackService } from './evidence-pack.service.js';
import type { ReportService } from './report.service.js';
import { rosterXlsx } from './report.xlsx.js';

const me = (res: { locals: Record<string, unknown> }) => res.locals.account as Account;
const activityId = (req: { params: unknown }) => Number((req.params as { id?: string }).id);

// Mounted under /api/v1/activities/:id
export function activityReportRouter(reports: ReportService): Router {
  const router = Router({ mergeParams: true });
  router.get('/reports', async (req, res) => {
    res.json(await reports.list(me(res).ref, activityId(req)));
  });
  router.post('/reports', async (req, res) => {
    res.status(201).json(await reports.create(me(res), activityId(req), req.body));
  });
  return router;
}

// Mounted under /api/v1/reports
export function reportRouter(reports: ReportService, packs: EvidencePackService): Router {
  const router = Router();
  router.get('/:id', async (req, res) => {
    res.json(await reports.get(me(res).ref, Number(req.params.id)));
  });
  router.post('/:id/certify', async (req, res) => {
    res.json(await reports.certify(me(res).ref, Number(req.params.id)));
  });
  router.get('/:id/pdf', async (req, res) => {
    const report = await reports.get(me(res).ref, Number(req.params.id));
    res.attachment(`รายงานกิจกรรม-${report.activityId}-รุ่นที่-${report.version}.pdf`).set('Cache-Control', 'private, no-store').send(await reportPdf(report));
  });
  router.get('/:id/xlsx', async (req, res) => {
    const roster = await reports.roster(me(res), Number(req.params.id));
    res.attachment(`รายชื่อและชั่วโมง-${roster.activityId}.xlsx`).set('Cache-Control', 'private, no-store').send(await rosterXlsx(roster));
  });
  router.post('/:id/export', async (req, res) => {
    res.status(201).json(await packs.export(me(res).ref, Number(req.params.id), req.body));
  });
  return router;
}
