import { HttpError } from '../../http-error.js';
import { isId } from '../activity/activity.service.js';
import type { AttendanceService } from '../attendance/attendance.service.js';
import type { RegistrationRepository } from './registration.repository.js';

// FR02.03–FR02.05, FR02.07: the reason is returned as `code` so the page can show the matching message.
const REFUSALS = {
  student_not_found: [422, 'STUDENT_NOT_FOUND', 'ไม่พบข้อมูลนักศึกษา ตรวจสอบรหัสนักศึกษาไม่ได้ กรุณาติดต่อผู้จัดกิจกรรม'],
  duplicate: [409, 'REGISTRATION_DUPLICATE', 'คุณลงทะเบียนกิจกรรมนี้แล้ว ระบบไม่เพิ่มรายการซ้ำ'],
  closed: [409, 'REGISTRATION_CLOSED', 'กิจกรรมปิดรับลงทะเบียนแล้ว'],
  full: [409, 'REGISTRATION_FULL', 'กิจกรรมรับครบแล้ว'],
} as const;

export class RegistrationService {
  constructor(private repo: RegistrationRepository, private attendance: AttendanceService) {}

  async list(by: string, activityId: number) {
    await this.attendance.mustRecord(by, activityId);
    return this.repo.list(activityId);
  }

  async pin(studentRef: string, activityId: number, pinned: boolean) {
    if (!isId(activityId) || !(await this.repo.pin(activityId, studentRef, pinned))) throw new HttpError(404, 'ไม่พบกิจกรรม');
  }

  async register(activityId: number, studentRef: string) {
    const result = isId(activityId) ? await this.repo.register(activityId, studentRef) : 'no_activity';
    if (result === 'no_activity') throw new HttpError(404, 'ไม่พบกิจกรรม');
    if (result === 'ok') return;
    const [status, code, message] = REFUSALS[result];
    throw new HttpError(status, message, undefined, code);
  }
}
