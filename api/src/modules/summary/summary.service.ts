import { HttpError } from '../../http-error.js';
import type { Account } from '../access/account-source.js';
import type { ActivityService } from '../activity/activity.service.js';
import type { AttendanceService } from '../attendance/attendance.service.js';
import type { ReferenceService } from '../reference/reference.service.js';
import type { ReflectionService } from '../reflection/reflection.service.js';
import type { SummaryRepository } from './summary.repository.js';

const MAX = 2000;

export class SummaryService {
  constructor(private repo: SummaryRepository, private activities: ActivityService, private attendance: AttendanceService, private reflection: ReflectionService, private reference: ReferenceService) {}

  async get(by: Account, activityId: number) {
    await this.activities.mustOwn(by.ref, activityId);
    const { countsHours } = await this.activities.get(activityId, by);
    const { totalHours, ...totals } = await this.attendance.totals(activityId);
    return {
      activityId, countsHours, ...totals, totalVerifiedHours: countsHours ? totalHours : null,
      reflectionCount: await this.reflection.respondentCount(activityId), outcome: await this.repo.outcome(activityId),
    };
  }

  // P5-FR05.02, P5-FR05.03: without a range, the current term
  async myHours(studentRef: string, query: Record<string, unknown>) {
    const range = await this.reference.range(query);
    return { ...range, ...(await this.attendance.myHours(studentRef, range)) };
  }

  async hoursByStudent(organizerRef: string, query: Record<string, unknown>) {
    const range = await this.reference.range(query);
    return { ...range, students: await this.attendance.hoursByStudent(organizerRef, range) };
  }

  // P5-CFR03.02: the names and hours of each registered student
  async roster(by: Account, activityId: number) {
    await this.activities.mustOwn(by.ref, activityId);
    const { countsHours } = await this.activities.get(activityId, by);
    return { activityId, countsHours: countsHours as boolean, ...(await this.attendance.roster(activityId)) };
  }

  // P5-FR05.04
  async setOutcome(by: string, activityId: number, body: unknown) {
    await this.activities.mustOwn(by, activityId);
    const b = (body ?? {}) as Record<string, unknown>;
    const errors: Record<string, string> = {};
    const text = (field: string) => {
      const v = typeof b[field] === 'string' ? b[field].trim() : '';
      if (v.length > MAX) errors[field] = `ไม่เกิน ${MAX.toLocaleString('en-US')} ตัวอักษร`;
      return v;
    };
    const outcome = { result: text('result'), improvement: text('improvement'), reflectionSummary: text('reflectionSummary') || null };
    if (!outcome.result) errors.result = 'กรุณากรอกผลตามเป้าหมาย';
    if (typeof b.improvement !== 'string') errors.improvement = 'ต้องระบุข้อเสนอปรับปรุง หรือส่งเป็นข้อความว่าง';
    const count = Object.keys(errors).length;
    if (count) throw new HttpError(400, `บันทึกไม่สำเร็จ: มี ${count} ช่องต้องแก้ไข`, errors);
    await this.repo.saveOutcome(activityId, outcome, by);
    return outcome;
  }
}
