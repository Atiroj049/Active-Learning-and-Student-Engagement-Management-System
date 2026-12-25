import { checksumOf } from '../../canonical-json.js';
import { HttpError } from '../../http-error.js';
import type { Account } from '../access/account-source.js';
import { isId, type ActivityService } from '../activity/activity.service.js';
import type { EvidenceService } from '../evidence/evidence.service.js';
import type { ReferenceService } from '../reference/reference.service.js';
import type { SummaryService } from '../summary/summary.service.js';
import type { Outcome as ActivityOutcome } from '../summary/summary.repository.js';
import type { ActivityDay, Outcome } from '../activity/activity.validation.js';
import type { Report, ReportRepository } from './report.repository.js';

export type Period = { academic_year_id: string; term_id: string | null };
export type Snapshot = {
  period: Period;
  activity: {
    id: number; name: string; goal: string; activityType: string; location: string; organizerName: string;
    approvalRef: string | null; unitActivityCode: string | null; countsHours: boolean; hoursCriteriaSource: string | null; capacity: number | null;
    days: ActivityDay[]; outcomes: Outcome[];
  };
  totals: { registeredCount: number; attendedCount: number | null; reflectionCount: number | null; pendingCount: number; totalVerifiedHours: number | null };
  outcome: ActivityOutcome | null;
  evidence: { id: number; name: string; version: number; mimeType: string; size: number; sha256: string }[];
};

const MAX_FILES = 10; // DR-03

export class ReportService {
  constructor(private repo: ReportRepository, private activities: ActivityService, private summary: SummaryService, private evidence: EvidenceService, private reference: ReferenceService) {}

  async list(by: string, activityId: number) {
    await this.activities.mustOwn(by, activityId);
    return this.repo.list(activityId);
  }

  // ADR-03: aggregate data only, copied once
  async create(by: Account, activityId: number, body: unknown) {
    await this.activities.mustOwn(by.ref, activityId);
    await this.activities.mustHaveData(activityId);
    const dataAsOf = new Date();
    const evidence = await this.chosenFiles(by.ref, activityId, (body ?? {}) as Record<string, unknown>);
    const a = await this.activities.get(activityId, by);
    const { registeredCount, attendedCount, reflectionCount, pendingCount, totalVerifiedHours, outcome } = await this.summary.get(by, activityId);
    const snapshot: Snapshot = {
      period: await this.reference.periodOf(a.days[0].day),
      activity: {
        id: a.id, name: a.name, goal: a.goal, activityType: a.activityType, location: a.location, organizerName: a.organizerName,
        approvalRef: a.approvalRef, unitActivityCode: a.unitActivityCode, countsHours: a.countsHours, hoursCriteriaSource: a.hoursCriteriaSource, capacity: a.capacity,
        days: a.days, outcomes: a.outcomes,
      },
      totals: { registeredCount, attendedCount, reflectionCount, pendingCount, totalVerifiedHours }, outcome, evidence,
    };
    return this.repo.find(await this.repo.create(activityId, by.ref, dataAsOf, snapshot, checksumOf(snapshot)));
  }

  async get(by: string, id: number): Promise<Report> {
    const report = isId(id) ? await this.repo.find(id) : null;
    if (!report) throw new HttpError(404, 'ไม่พบรายงาน');
    await this.activities.mustOwn(by, report.activityId);
    return report;
  }

  async certify(by: string, id: number) {
    await this.get(by, id);
    if (!(await this.repo.certify(id, by))) throw new HttpError(409, 'รายงานรุ่นนี้รับรองแล้ว', undefined, 'REPORT_NOT_DRAFT');
    return this.get(by, id);
  }

  // P5-CFR03.02: names and hours of now, not of the report version
  async roster(by: Account, id: number) {
    const { snapshot, activityId, version } = await this.get(by.ref, id);
    await this.activities.mustHaveData(activityId);
    return { name: snapshot.activity.name, version, ...(await this.summary.roster(by, activityId)) };
  }

  private async chosenFiles(by: string, activityId: number, body: Record<string, unknown>): Promise<Snapshot['evidence']> {
    const ids = body.evidenceFileIds ?? [];
    const fail = (field: string, message: string) => new HttpError(400, message, { [field]: message });
    if (!Array.isArray(ids) || ids.length > MAX_FILES || new Set(ids).size < ids.length) throw fail('evidenceFileIds', `เลือกไฟล์หลักฐานได้ไม่เกิน ${MAX_FILES} ไฟล์ และห้ามซ้ำกัน`);
    if (!ids.length) return [];
    const files = await this.evidence.list(by, activityId);
    const chosen = ids.map((id) => files.find((f) => f.id === id));
    if (chosen.some((f) => !f)) throw fail('evidenceFileIds', 'ไม่พบไฟล์หลักฐานที่เลือกในกิจกรรมนี้');
    if (body.noPersonalData !== true) throw fail('noPersonalData', 'กรุณายืนยันว่าไฟล์ที่เลือกไม่มีข้อมูลส่วนบุคคลของนักศึกษา');
    return chosen.map(({ id, name, version, mimeType, size, sha256 }) => ({ id, name, version, mimeType, size, sha256 }));
  }
}
