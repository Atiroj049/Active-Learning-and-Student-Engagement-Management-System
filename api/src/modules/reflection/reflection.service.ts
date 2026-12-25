import { HttpError } from '../../http-error.js';
import type { Account } from '../access/account-source.js';
import type { ActivityService } from '../activity/activity.service.js';
import type { AttendanceService } from '../attendance/attendance.service.js';
import type { Form, ReflectionRepository, SavedAnswer } from './reflection.repository.js';

const isOpen = (f: Form) => f.opensAt <= new Date() && new Date() <= f.closesAt;
const thaiTime = (d: Date) => d.toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' });
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/; // the zone is required
const dateTime = (v: unknown) => {
  const d = typeof v === 'string' && DATE_TIME.test(v) ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

// Exactly 3 non-blank texts; puts a message per wrong item in `errors`
function three(v: unknown, field: string, label: string, max: number, errors: Record<string, string>): string[] {
  if (!Array.isArray(v) || v.length !== 3) {
    errors[field] = `ต้องมี${label}ครบ 3 ข้อ`;
    return [];
  }
  return v.map((item, i) => {
    const text = typeof item === 'string' ? item.trim() : '';
    if (!text) errors[`${field}.${i}`] = `กรุณากรอก${label}ข้อ ${i + 1}`;
    else if (text.length > max) errors[`${field}.${i}`] = `ไม่เกิน ${max.toLocaleString('en-US')} ตัวอักษร`;
    return text;
  });
}
function refuse(errors: Record<string, string>) {
  const count = Object.keys(errors).length;
  if (count) throw new HttpError(400, `บันทึกไม่สำเร็จ: มี ${count} ช่องต้องแก้ไข`, errors);
}

export class ReflectionService {
  constructor(private repo: ReflectionRepository, private activities: ActivityService, private attendance: AttendanceService) {}

  async form(viewer: Account, activityId: number) {
    const student = viewer.role === 'student';
    if (student) await this.activities.get(activityId, viewer);
    else await this.activities.mustOwn(viewer.ref, activityId);
    const form = await this.repo.form(activityId);
    if (!form) throw new HttpError(404, 'ผู้จัดยังไม่ได้กำหนดคำถาม Reflection');
    // null = the student may not answer (P5-FR04.03)
    return { ...form, open: isOpen(form), ...(student && { myAnswer: (await this.rows(activityId, viewer.ref))[0] ?? null }) };
  }

  async setup(by: string, activityId: number, body: unknown) {
    await this.activities.mustOwn(by, activityId);
    const b = (body ?? {}) as Record<string, unknown>;
    const errors: Record<string, string> = {};
    const questions = three(b.questions, 'questions', 'คำถาม', 500, errors);
    const opensAt = dateTime(b.opensAt), closesAt = dateTime(b.closesAt);
    if (!opensAt) errors.opensAt = 'กรุณาระบุวันและเวลาเปิดรับ';
    if (!closesAt) errors.closesAt = 'กรุณาระบุวันและเวลาปิดรับ';
    else if (opensAt && closesAt <= opensAt) errors.closesAt = 'เวลาปิดรับต้องอยู่หลังเวลาเปิดรับ';
    refuse(errors);
    const result = await this.repo.saveSetup(activityId, { questions, opensAt: opensAt!, closesAt: closesAt! }, by);
    if (result === 'before_end') refuse({ opensAt: 'เวลาเปิดรับต้องไม่ก่อนเวลาสิ้นสุดของวันกิจกรรมวันสุดท้าย' });
    if (result === 'has_answers') throw new HttpError(409, 'แก้คำถามไม่ได้ เพราะมีนักศึกษาตอบแล้ว', undefined, 'REFLECTION_HAS_ANSWERS');
    const form = (await this.repo.form(activityId))!;
    return { ...form, open: isOpen(form) };
  }

  async answer(student: Account, activityId: number, body: unknown) {
    await this.activities.get(activityId, student);
    const [attendee] = await this.attendance.attendees(activityId, student.ref);
    if (!attendee) throw new HttpError(403, 'ตอบได้เฉพาะผู้ที่ถูกบันทึกว่าเข้าร่วมกิจกรรมนี้', undefined, 'REFLECTION_NOT_ELIGIBLE');
    const errors: Record<string, string> = {};
    const answers = three((body as { answers?: unknown } | undefined)?.answers, 'answers', 'คำตอบ', 2000, errors);
    refuse(errors);
    return row(attendee, await this.repo.saveAnswer(activityId, student.ref, answers, mustBeOpen));
  }

  async answers(by: string, activityId: number) {
    await this.activities.mustOwn(by, activityId);
    return this.rows(activityId);
  }

  // P5-FR05.01, P5-FR05.05: only current attendees count; null until the window has opened
  async respondentCount(activityId: number) {
    const form = await this.repo.form(activityId);
    if (!form || form.opensAt > new Date()) return null;
    return (await this.rows(activityId)).filter((r) => r.status === 'submitted').length;
  }

  // One row per student who may answer, so the answer of a student changed to absent stays hidden
  private async rows(activityId: number, studentRef?: string) {
    const attendees = await this.attendance.attendees(activityId, studentRef);
    const saved = new Map((await this.repo.answers(activityId)).map((a) => [a.studentRef, a]));
    return attendees.map((a) => row(a, saved.get(a.studentRef)));
  }
}

const row = (who: { studentRef: string; displayName: string }, a?: SavedAnswer) => ({
  ...who, status: a ? 'submitted' : 'not_submitted',
  questionSetVersion: a?.questionSetVersion ?? null, answers: a?.answers ?? null, updatedAt: a?.updatedAt ?? null,
});

function mustBeOpen(form: Form | null): Form {
  if (!form) throw new HttpError(404, 'ผู้จัดยังไม่ได้กำหนดคำถาม Reflection');
  if (isOpen(form)) return form;
  const message = form.opensAt > new Date() ? `ยังไม่เปิดรับ Reflection เปิดรับ ${thaiTime(form.opensAt)}` : `ปิดรับ Reflection แล้วเมื่อ ${thaiTime(form.closesAt)}`;
  throw new HttpError(409, message, undefined, 'REFLECTION_CLOSED', { opensAt: form.opensAt, closesAt: form.closesAt });
}
