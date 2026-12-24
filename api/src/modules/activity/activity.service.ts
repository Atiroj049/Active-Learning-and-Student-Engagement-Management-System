import { HttpError } from '../../http-error.js';
import type { Account } from '../access/account-source.js';
import type { ReferenceService } from '../reference/reference.service.js';
import type { ActivityRepository } from './activity.repository.js';
import { validateActivity, type Outcome } from './activity.validation.js';

export const isId = (id: number) => Number.isInteger(id) && id >= 1 && id <= 2_147_483_647; // PostgreSQL serial range

export class ActivityService {
  constructor(private repo: ActivityRepository, private reference: ReferenceService) {}

  // SRS ภาคผนวก ง: a recorder account sees only the activities granted to it; `recording` asks for the same list for any role.
  list(viewer: Account, only: { mine: boolean; recording: boolean }) {
    return this.repo.list(only.mine ? viewer.ref : undefined, only.recording || viewer.role === 'recorder' ? viewer.ref : undefined);
  }

  async get(id: number, viewer: Account) {
    const activity = isId(id) ? await this.repo.get(id, viewer.ref) : null;
    if (!activity || (viewer.role === 'recorder' && !activity.canRecord)) throw new HttpError(404, 'ไม่พบกิจกรรม');
    return activity;
  }

  async create(organizerRef: string, body: unknown) {
    return this.repo.create(organizerRef, await this.valid(body));
  }

  async update(organizerRef: string, id: number, body: unknown) {
    await this.mustOwn(organizerRef, id);
    const value = await this.valid(body, (await this.repo.get(id))!.outcomes);
    await this.repo.update(id, value).catch((err) => {
      if (err.code === '23503') throw new HttpError(409, 'ลบวันกิจกรรมที่บันทึกการเข้าร่วมแล้วไม่ได้', undefined, 'DAY_HAS_ATTENDANCE');
      throw err;
    });
  }

  async setRegistrationOpen(organizerRef: string, id: number, open: unknown) {
    if (typeof open !== 'boolean') throw new HttpError(400, 'ต้องระบุ open เป็น true หรือ false');
    await this.mustOwn(organizerRef, id);
    await this.repo.setRegistrationOpen(id, open);
  }

  // DR-02: only the organizer responsible for the activity may change it.
  async mustOwn(organizerRef: string, id: number) {
    const owner = isId(id) ? await this.repo.organizerOf(id) : null;
    if (!owner) throw new HttpError(404, 'ไม่พบกิจกรรม');
    if (owner !== organizerRef) throw new HttpError(403, 'แก้ไขได้เฉพาะกิจกรรมที่คุณรับผิดชอบ');
  }

  private async valid(body: unknown, saved: Outcome[] = []) {
    const { value, errors } = validateActivity(body, await this.reference.get(), saved);
    if (!value) throw new HttpError(400, `บันทึกไม่สำเร็จ: มี ${Object.keys(errors!).length} ช่องต้องแก้ไข`, errors);
    return value;
  }
}
