import express from 'express';
import cookieParser from 'cookie-parser';
import type { Db } from './db.js';
import { errorHandler } from './http-error.js';
import type { AccountSource } from './modules/access/account-source.js';
import { AuthService } from './modules/access/auth.service.js';
import { authRouter } from './modules/access/auth.controller.js';
import { requireAuth } from './modules/access/auth.middleware.js';
import { RecorderRepository } from './modules/access/recorder.repository.js';
import { RecorderService } from './modules/access/recorder.service.js';
import { recorderRouter } from './modules/access/recorder.controller.js';
import { ActivityRepository } from './modules/activity/activity.repository.js';
import { ActivityService } from './modules/activity/activity.service.js';
import { activityRouter } from './modules/activity/activity.controller.js';
import { RegistrationRepository } from './modules/registration/registration.repository.js';
import { RegistrationService } from './modules/registration/registration.service.js';
import { registrationRouter } from './modules/registration/registration.controller.js';
import { AttendanceRepository } from './modules/attendance/attendance.repository.js';
import { AttendanceService } from './modules/attendance/attendance.service.js';
import { attendanceRouter, myHoursRouter } from './modules/attendance/attendance.controller.js';
import { EvidenceRepository } from './modules/evidence/evidence.repository.js';
import { EvidenceService } from './modules/evidence/evidence.service.js';
import { activityEvidenceRouter, evidenceRouter } from './modules/evidence/evidence.controller.js';
import { ReflectionRepository } from './modules/reflection/reflection.repository.js';
import { ReflectionService } from './modules/reflection/reflection.service.js';
import { reflectionRouter } from './modules/reflection/reflection.controller.js';
import { SummaryRepository } from './modules/summary/summary.repository.js';
import { SummaryService } from './modules/summary/summary.service.js';
import { summaryRouter } from './modules/summary/summary.controller.js';
import { referenceRouter } from './modules/reference/reference.controller.js';

type AppConfig = { db: Db; accountSource: AccountSource; jwtSecret: string; webOrigin: string; filesDir: string; evidenceMaxBytes: number; eticket?: boolean };

export function createApp({ db, accountSource, jwtSecret, webOrigin, filesDir, evidenceMaxBytes, eticket = false }: AppConfig) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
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
  app.use('/api/v1/auth', authRouter(auth));
  app.use('/api/v1/reference', requireAuth(auth), referenceRouter());
  const activityRepo = new ActivityRepository(db);
  const activities = new ActivityService(activityRepo);
  const recorderRepo = new RecorderRepository(db);
  const attendance = new AttendanceService(new AttendanceRepository(db), activityRepo, recorderRepo, jwtSecret);
  const evidence = new EvidenceService(new EvidenceRepository(db), activityRepo, filesDir);
  const reflection = new ReflectionService(new ReflectionRepository(db), activities, attendance);
  const summary = new SummaryService(new SummaryRepository(db), activities, attendance, reflection);
  app.use('/api/v1/activities/:id', requireAuth(auth), registrationRouter(new RegistrationService(new RegistrationRepository(db))),
    attendanceRouter(attendance, eticket), activityEvidenceRouter(evidence, evidenceMaxBytes), recorderRouter(new RecorderService(recorderRepo, activities)),
    reflectionRouter(reflection), summaryRouter(summary));
  app.use('/api/v1/evidence', requireAuth(auth), evidenceRouter(evidence));
  app.use('/api/v1/activities', requireAuth(auth), activityRouter(activities));
  app.use('/api/v1/me', requireAuth(auth), myHoursRouter(attendance));
  app.use(errorHandler);
  return app;
}
