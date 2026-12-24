import express from 'express';
import cookieParser from 'cookie-parser';
import type { Db } from './db.js';
import { FileTrash } from './file-trash.js';
import { errorHandler } from './http-error.js';
import { partnerErrors } from './partner-error.js';
import type { AccountSource } from './modules/access/account-source.js';
import { AuthService } from './modules/access/auth.service.js';
import { authRouter } from './modules/access/auth.controller.js';
import { ApiKeys } from './modules/access/api-key.js';
import { apiKeyOrSession, requireAuth, requireNotice } from './modules/access/auth.middleware.js';
import { PrivacyRepository } from './modules/access/privacy.repository.js';
import { privacyRouter } from './modules/access/privacy.controller.js';
import { RecorderRepository } from './modules/access/recorder.repository.js';
import { RecorderService } from './modules/access/recorder.service.js';
import { recorderRouter } from './modules/access/recorder.controller.js';
import { ActivityRepository } from './modules/activity/activity.repository.js';
import { ActivityService } from './modules/activity/activity.service.js';
import { activityRouter } from './modules/activity/activity.controller.js';
import { PosterService } from './modules/activity/poster.service.js';
import { posterRouter } from './modules/activity/poster.controller.js';
import { RegistrationRepository } from './modules/registration/registration.repository.js';
import { RegistrationService } from './modules/registration/registration.service.js';
import { registrationRouter } from './modules/registration/registration.controller.js';
import { AttendanceRepository } from './modules/attendance/attendance.repository.js';
import { AttendanceService } from './modules/attendance/attendance.service.js';
import { attendanceRouter, hoursSummaryRouter, myHoursRouter } from './modules/attendance/attendance.controller.js';
import { EvidenceRepository } from './modules/evidence/evidence.repository.js';
import { EvidenceService } from './modules/evidence/evidence.service.js';
import { activityEvidenceRouter, evidenceRouter } from './modules/evidence/evidence.controller.js';
import { ReflectionRepository } from './modules/reflection/reflection.repository.js';
import { ReflectionService } from './modules/reflection/reflection.service.js';
import { reflectionRouter } from './modules/reflection/reflection.controller.js';
import { SummaryRepository } from './modules/summary/summary.repository.js';
import { SummaryService } from './modules/summary/summary.service.js';
import { summaryRouter } from './modules/summary/summary.controller.js';
import { ReferenceRepository } from './modules/reference/reference.repository.js';
import { ReferenceService } from './modules/reference/reference.service.js';
import { referenceRouter } from './modules/reference/reference.controller.js';
import { ImportRepository } from './modules/import/import.repository.js';
import { ImportService } from './modules/import/import.service.js';
import { importRouter } from './modules/import/import.controller.js';
import { ReportRepository } from './modules/report/report.repository.js';
import { ReportService } from './modules/report/report.service.js';
import { P1P2Client, type P1P2Config } from './modules/report/p1p2.client.js';
import { EvidencePackService } from './modules/report/evidence-pack.service.js';
import { exportRouter } from './modules/report/export.controller.js';
import { activityReportRouter, reportRouter } from './modules/report/report.controller.js';
import { RetentionRepository } from './modules/retention/retention.repository.js';
import { RetentionService } from './modules/retention/retention.service.js';
import { retentionRouter } from './modules/retention/retention.controller.js';

type AppConfig = {
  db: Db; accountSource: AccountSource; jwtSecret: string; webOrigin: string; filesDir: string; evidenceMaxBytes: number; eticket?: boolean;
  posterMaxBytes?: number;
  retentionDays?: number; // not set: personal data cannot be deleted
  p1p2?: P1P2Config; // not set: an evidence pack is a file to download
};

export function createApp({ db, accountSource, jwtSecret, webOrigin, filesDir, evidenceMaxBytes, eticket = false, posterMaxBytes = 5 * 1024 * 1024, retentionDays, p1p2 }: AppConfig) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cookieParser());

  // P5-N08: reject state-changing requests that a browser sent from another site.
  app.use((req, res, next) => {
    const origin = req.get('Origin');
    if (req.method !== 'GET' && req.method !== 'HEAD' && origin && origin !== webOrigin) {
      return res.status(403).json({ code: 'ORIGIN_NOT_ALLOWED', message: 'Origin ไม่ได้รับอนุญาต' });
    }
    next();
  });

  const auth = new AuthService(accountSource, jwtSecret);
  const privacy = new PrivacyRepository(db);
  const signedIn = [requireAuth(auth), requireNotice(privacy)];
  const partnerOrUser = apiKeyOrSession(new ApiKeys(db), express.Router().use(signedIn));
  app.use('/api/v1/import-batches', partnerOrUser, importRouter(new ImportService(new ImportRepository(db))), partnerErrors); // has its own body limit
  app.use(express.json({ limit: '100kb' }));
  app.use('/api/v1/auth', authRouter(auth, privacy));
  app.use('/api/v1/privacy-notice', requireAuth(auth), privacyRouter(privacy));
  const reference = new ReferenceService(new ReferenceRepository(db));
  app.use('/api/v1/reference', signedIn, referenceRouter(reference));
  const activityRepo = new ActivityRepository(db);
  const activities = new ActivityService(activityRepo, reference);
  const recorderRepo = new RecorderRepository(db);
  const attendance = new AttendanceService(new AttendanceRepository(db), activityRepo, recorderRepo, reference, jwtSecret);
  const evidence = new EvidenceService(new EvidenceRepository(db), activityRepo, filesDir);
  const trash = new FileTrash(db, evidence.privateDir);
  const reflection = new ReflectionService(new ReflectionRepository(db), activities, attendance);
  const summary = new SummaryService(new SummaryRepository(db), activities, attendance, reflection);
  const reportRepo = new ReportRepository(db);
  const reports = new ReportService(reportRepo, activities, summary, evidence, reference);
  const packs = new EvidencePackService(reportRepo, reports, reference, evidence.privateDir, p1p2 ? new P1P2Client(p1p2) : null);
  app.use('/api/v1/activities/:id', signedIn, registrationRouter(new RegistrationService(new RegistrationRepository(db), attendance)),
    attendanceRouter(attendance, eticket), activityEvidenceRouter(evidence, evidenceMaxBytes), recorderRouter(new RecorderService(recorderRepo, activities)),
    reflectionRouter(reflection), summaryRouter(summary), activityReportRouter(reports),
    posterRouter(new PosterService(activityRepo, activities, evidence.privateDir, trash), posterMaxBytes), retentionRouter(new RetentionService(new RetentionRepository(db), activities, trash, retentionDays)));
  app.use('/api/v1/reports', signedIn, reportRouter(reports, packs));
  app.use('/api/v1/exports', partnerOrUser, exportRouter(packs), partnerErrors);
  app.use('/api/v1/evidence', signedIn, evidenceRouter(evidence));
  app.use('/api/v1/activities', signedIn, activityRouter(activities));
  app.use('/api/v1/me', signedIn, myHoursRouter(attendance));
  app.use('/api/v1/summary', signedIn, hoursSummaryRouter(attendance));
  app.use(errorHandler);
  return app;
}
