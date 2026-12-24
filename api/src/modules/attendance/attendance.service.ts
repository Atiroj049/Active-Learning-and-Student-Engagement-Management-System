import { HttpError } from '../../http-error.js';
import type { ActivityRepository } from '../activity/activity.repository.js';
import type { RecorderRepository } from '../access/recorder.repository.js';
import type { ReferenceService } from '../reference/reference.service.js';
import { isId } from '../activity/activity.service.js';
import { bangkokTime, type AttendanceRepository, type Entry } from './attendance.repository.js';
import { signTicket, verifyTicket } from './ticket.js';

const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

// 0 when the activity does not count hours (CR-6)
function maxHoursOf(info: { maxHours: number | null; countsHours: boolean }) {
  if (!info.countsHours) return 0;
  if (!info.maxHours) throw new HttpError(409, 'วันกิจกรรมนี้ยังไม่ได้กำหนดชั่วโมงสูงสุด ให้แก้ไขกิจกรรมก่อน');
  return info.maxHours;
}

export class AttendanceService {
  constructor(private repo: AttendanceRepository, private activities: ActivityRepository, private recorders: RecorderRepository, private reference: ReferenceService, private ticketSecret: string) {}

  async sheet(by: string, activityId: number, day: string) {
    await this.mustRecord(by, activityId);
    const info = await this.dayInfo(activityId, day);
    return { day, ...info, rows: await this.repo.sheet(activityId, day) };
  }

  async record(by: string, activityId: number, day: string, studentRef: string, body: unknown) {
    await this.mustRecord(by, activityId, studentRef);
    const info = await this.dayInfo(activityId, day);
    if (!(await this.repo.isRegistered(activityId, studentRef))) throw new HttpError(404, 'นักศึกษาคนนี้ไม่ได้ลงทะเบียนกิจกรรมนี้', undefined, 'NOT_REGISTERED');
    const b = (body ?? {}) as Record<string, unknown>;
    const errors: Record<string, string> = {};
    const evidence = typeof b.evidence === 'string' ? b.evidence.trim() : '';
    if (!evidence) errors.evidence = 'กรุณาระบุหลักฐานอ้างอิง';
    else if (evidence.length > 200) errors.evidence = 'ไม่เกิน 200 ตัวอักษร';
    const reason = typeof b.reason === 'string' ? b.reason.trim() : '';
    if (reason.length > 500) errors.reason = 'ไม่เกิน 500 ตัวอักษร';
    if (typeof b.attended !== 'boolean') errors.attended = 'กรุณาเลือกการเข้าร่วม';
    // CR-6: an activity that does not count hours stores 0. FR03.02/03.07: 0 or a whole number 1..max of that day.
    const max = maxHoursOf(info);
    const hours = info.countsHours ? b.hours : 0;
    if (info.countsHours) {
      if (!Number.isInteger(hours) || (hours as number) < 0 || (hours as number) > max) errors.hours = `ต้องเป็นจำนวนเต็ม 0 หรือ 1–${max}`;
      else if (b.attended === false && hours !== 0) errors.hours = 'ไม่เข้าร่วมต้องเป็น 0 ชั่วโมง';
    }
    if (Object.keys(errors).length) throw new HttpError(400, `บันทึกไม่สำเร็จ: มี ${Object.keys(errors).length} ช่องต้องแก้ไข`, errors);
    const entry: Entry = { attended: b.attended as boolean, evidence, hours: hours as number };
    const result = await this.repo.save(activityId, studentRef, day, entry, by, reason);
    if (result === 'over_max') throw new HttpError(400, 'บันทึกไม่สำเร็จ: มี 1 ช่องต้องแก้ไข', { hours: 'ชั่วโมงสูงสุดของวันนี้เพิ่งถูกแก้ไข กรุณาโหลดหน้าใหม่แล้วบันทึกอีกครั้ง' });
    if (result === 'reason_required') throw new HttpError(400, 'แก้รายการที่ตรวจสอบแล้วต้องระบุเหตุผล', { reason: 'กรุณาระบุเหตุผลก่อนบันทึกการแก้ไข' }, 'REASON_REQUIRED');
  }

  async ticket(studentRef: string, activityId: number) {
    if (!isId(activityId) || !(await this.repo.isRegistered(activityId, studentRef))) throw new HttpError(404, 'ยังไม่ได้ลงทะเบียนกิจกรรมนี้', undefined, 'NOT_REGISTERED');
    return {
      token: signTicket(this.ticketSecret, activityId, studentRef), studentRef,
      displayName: await this.repo.displayName(studentRef), days: await this.repo.myDays(activityId, studentRef),
    };
  }

  // CR-8 (decided by the user 15 Dec): valid scan = attended + that day's max hours (0 if the activity does not count hours) + verified at once
  async scan(by: string, activityId: number, day: string, token: unknown) {
    await this.mustRecord(by, activityId);
    const info = await this.dayInfo(activityId, day);
    const t = verifyTicket(this.ticketSecret, token);
    if (!t) throw new HttpError(400, 'QR ไม่ถูกต้อง: QR นี้ไม่ได้ออกโดยระบบ หรือถูกแก้ไข ให้เช็กชื่อจากรายชื่อแทน', undefined, 'invalid');
    await this.mustRecord(by, activityId, t.studentRef);
    if (t.activityId !== activityId) {
      const name = await this.repo.activityName(t.activityId);
      throw new HttpError(409, `ไม่ใช่ E-ticket ของกิจกรรมนี้: QR นี้เป็นของ “${name ?? 'กิจกรรมอื่น'}” ตรวจว่าเลือกกิจกรรมถูกหรือไม่`, undefined, 'other_activity');
    }
    if (!(await this.repo.isRegistered(activityId, t.studentRef))) throw new HttpError(404, 'นักศึกษาคนนี้ไม่ได้ลงทะเบียนกิจกรรมนี้แล้ว', undefined, 'not_registered');
    const hours = maxHoursOf(info);
    const now = bangkokTime(new Date());
    const { inserted, recordedAt } = await this.repo.scanCheckIn(activityId, t.studentRef, day, { attended: true, evidence: `สแกน E-ticket ${now}`, hours }, by);
    return { result: inserted ? 'checked_in' : 'duplicate', studentRef: t.studentRef, displayName: await this.repo.displayName(t.studentRef), hours, recordedAt };
  }

  // shortcut: an undo leaves no history (who, when, why), add it before E-ticket (CR-8) is turned on
  async undoScan(by: string, activityId: number, day: string, studentRef: string) {
    await this.mustRecord(by, activityId, studentRef);
    await this.dayInfo(activityId, day);
    const result = await this.repo.undoScan(activityId, studentRef, day);
    if (result === 'not_scan') throw new HttpError(409, 'แถวนี้ไม่ได้มาจากการสแกนหรือถูกแก้ไขแล้ว ให้แก้ไขพร้อมเหตุผลแทน');
    if (result === 'none') throw new HttpError(404, 'ไม่พบการเช็กอินนี้');
  }

  // P5-FR05.02, P5-FR05.03: without a range, the current term
  async myHours(studentRef: string, query: Record<string, unknown>) {
    const range = await this.reference.range(query);
    return { ...range, ...(await this.repo.myHours(studentRef, range)) };
  }

  async hoursByStudent(organizerRef: string, query: Record<string, unknown>) {
    const range = await this.reference.range(query);
    return { ...range, students: await this.repo.hoursByStudent(organizerRef, range) };
  }

  // P5-FR03.03, P5-N02.02
  async history(by: string, activityId: number, studentRef?: string) {
    await this.mustRecord(by, activityId);
    return this.repo.history(activityId, studentRef);
  }

  attendees(activityId: number, studentRef?: string) {
    return this.repo.attendees(activityId, studentRef);
  }

  totals(activityId: number) {
    return this.repo.totals(activityId);
  }

  roster(activityId: number) {
    return this.repo.roster(activityId);
  }

  // P5-FR03.01, FR03.09: the organizer, or an account the organizer granted, and never for the caller's own row
  async mustRecord(by: string, activityId: number, studentRef?: string) {
    const owner = isId(activityId) ? await this.activities.organizerOf(activityId) : null;
    if (!owner) throw new HttpError(404, 'ไม่พบกิจกรรม');
    if (owner !== by && !(await this.recorders.isActive(activityId, by))) throw new HttpError(403, 'ดูและบันทึกได้เฉพาะกิจกรรมที่คุณรับผิดชอบหรือได้รับมอบสิทธิ์');
    if (studentRef === by) throw new HttpError(403, 'บันทึกการเข้าร่วมของตนเองไม่ได้ ให้ผู้จัดหรือผู้บันทึกคนอื่นบันทึกแทน');
  }

  private async dayInfo(activityId: number, day: string) {
    const info = isDay(day) ? await this.repo.day(activityId, day) : null;
    if (!info) throw new HttpError(404, 'ไม่พบวันกิจกรรมนี้');
    return info;
  }
}
