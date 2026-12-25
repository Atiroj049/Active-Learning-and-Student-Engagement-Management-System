import { HttpError } from '../../http-error.js';
import type { ActivityService } from '../activity/activity.service.js';
import type { RecorderRepository } from './recorder.repository.js';

// P5-FR03.09: the organizer lets other accounts, students included, record attendance in one activity.
export class RecorderService {
  constructor(private repo: RecorderRepository, private activities: ActivityService) {}

  async list(by: string, activityId: number) {
    await this.activities.mustOwn(by, activityId);
    return this.repo.list(activityId);
  }

  async grant(by: string, activityId: number, ref: string) {
    await this.activities.mustOwn(by, activityId);
    if (ref === by) throw new HttpError(422, 'คุณเป็นผู้จัดกิจกรรมนี้ บันทึกการเข้าร่วมได้อยู่แล้ว', undefined, 'ACCOUNT_NOT_RECORDER');
    const grant = await this.repo.grant(activityId, ref, by);
    if (!grant) throw new HttpError(422, 'ไม่พบบัญชีนี้ในระบบ กรุณาตรวจสอบรหัสอีกครั้ง', undefined, 'ACCOUNT_NOT_RECORDER');
    return grant;
  }

  async revoke(by: string, activityId: number, ref: string) {
    await this.activities.mustOwn(by, activityId);
    if (!(await this.repo.revoke(activityId, ref, by))) throw new HttpError(404, 'บัญชีนี้ไม่มีสิทธิ์ผู้บันทึกในกิจกรรมนี้');
  }
}
