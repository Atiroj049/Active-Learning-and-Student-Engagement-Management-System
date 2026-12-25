import { randomUUID } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FileTrash } from '../../file-trash.js';
import { HttpError } from '../../http-error.js';
import type { Account } from '../access/account-source.js';
import { FILE_TYPES, startsWith } from '../evidence/evidence.service.js';
import type { ActivityRepository } from './activity.repository.js';
import type { ActivityService } from './activity.service.js';

const IMAGES = FILE_TYPES.filter((t) => t.mimeType.startsWith('image/'));

// P5-FR01.09: one picture per activity, kept outside the web root (CON-05)
export class PosterService {
  constructor(private repo: ActivityRepository, private activities: ActivityService, readonly privateDir: string, private trash: FileTrash) {}

  mustOwn(by: string, activityId: number) {
    return this.activities.mustOwn(by, activityId);
  }

  // Whoever may see the activity may see its poster
  async open(viewer: Account, activityId: number) {
    await this.activities.get(activityId, viewer);
    const poster = await this.repo.poster(activityId);
    if (!poster) throw new HttpError(404, 'กิจกรรมนี้ไม่มีโปสเตอร์');
    return poster;
  }

  async set(activityId: number, bytes: Buffer | undefined, rawAlt: unknown) {
    const alt = typeof rawAlt === 'string' ? rawAlt.trim() : '';
    const errors: Record<string, string> = {};
    if (!bytes) errors.file = 'กรุณาเลือกภาพ';
    if (!alt || alt.length > 250) errors.alt = 'กรุณาอธิบายภาพ ไม่เกิน 250 ตัวอักษร';
    if (Object.keys(errors).length) throw new HttpError(400, `บันทึกไม่สำเร็จ: มี ${Object.keys(errors).length} ช่องต้องแก้ไข`, errors);
    const type = IMAGES.find((t) => startsWith(bytes!, t.magic));
    if (!type) throw new HttpError(415, 'รองรับเฉพาะไฟล์ .jpg, .jpeg หรือ .png', undefined, 'FILE_TYPE_NOT_ALLOWED');
    const key = randomUUID(), file = path.join(this.privateDir, key);
    try {
      await writeFile(file, bytes!, { mode: 0o600 });
      await this.repo.setPoster(activityId, { key, mimeType: type.mimeType, alt });
    } catch (err) {
      await rm(file, { force: true });
      throw err;
    }
    await this.trash.empty();
  }

  async remove(by: string, activityId: number) {
    await this.mustOwn(by, activityId);
    if (!(await this.repo.setPoster(activityId, null))) throw new HttpError(404, 'กิจกรรมนี้ไม่มีโปสเตอร์');
    await this.trash.empty();
  }
}
