import type { FileTrash } from '../../file-trash.js';
import { HttpError } from '../../http-error.js';
import { bangkokDay } from '../../thai-time.js';
import type { ActivityService } from '../activity/activity.service.js';
import type { RetentionRepository } from './retention.repository.js';

export class RetentionService {
  // `days` not set: nothing may be deleted (RETENTION_DAYS)
  constructor(private repo: RetentionRepository, private activities: ActivityService, private trash: FileTrash, private days?: number) {}

  async purge(by: string, activityId: number) {
    await this.activities.mustOwn(by, activityId);
    const done = this.days === undefined ? null : await this.repo.purge(activityId, by, bangkokDay(new Date()), this.days);
    if (!done) throw new HttpError(409, 'ข้อมูลกิจกรรมนี้ยังไม่ครบระยะเก็บรักษา', undefined, 'RETENTION_NOT_DUE');
    await this.trash.empty();
    return { activityId, deletedBy: by, ...done };
  }
}
