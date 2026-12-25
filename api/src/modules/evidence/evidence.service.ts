import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { HttpError } from '../../http-error.js';
import type { ActivityRepository } from '../activity/activity.repository.js';
import { isId } from '../activity/activity.service.js';
import type { EvidenceRepository } from './evidence.repository.js';

// CR-18 (#45): PDF, JPG and PNG, recognised by their first bytes. The name must match too, or a PDF saved as .html would open in a browser.
export const FILE_TYPES = [
  { mimeType: 'application/pdf', magic: Buffer.from('%PDF-'), ext: /\.pdf$/i },
  { mimeType: 'image/jpeg', magic: Buffer.from([0xff, 0xd8, 0xff]), ext: /\.jpe?g$/i },
  { mimeType: 'image/png', magic: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ext: /\.png$/i },
];

export const startsWith = (bytes: Buffer, magic: Buffer) => bytes.subarray(0, magic.length).equals(magic);

export type Upload = { path: string; filename: string; originalname: string; size: number };

export class EvidenceService {
  readonly quarantineDir: string;
  readonly privateDir: string;

  constructor(private repo: EvidenceRepository, private activities: ActivityRepository, filesDir: string) {
    this.quarantineDir = path.resolve(filesDir, 'quarantine');
    this.privateDir = path.resolve(filesDir, 'private');
    for (const dir of [this.quarantineDir, this.privateDir]) mkdirSync(dir, { recursive: true, mode: 0o700 });
  }

  async list(by: string, activityId: number) {
    await this.mustOwn(by, activityId);
    return this.repo.list(activityId);
  }

  // The upload waits in quarantine; it moves to private only after every check, and its row is written last (SD-04).
  async add(by: string, activityId: number, file: Upload | undefined, rawNote: unknown) {
    if (!file) throw invalid('file', 'กรุณาเลือกไฟล์');
    const stored = path.join(this.privateDir, file.filename);
    try {
      const name = file.originalname.normalize('NFC'); // macOS sends decomposed names, which would start a separate version list
      if (name.length > 200) throw invalid('file', 'ชื่อไฟล์ต้องไม่เกิน 200 ตัวอักษร');
      const note = typeof rawNote === 'string' ? rawNote.trim() : '';
      if (note.length > 200) throw invalid('note', 'ไม่เกิน 200 ตัวอักษร');
      const bytes = await readFile(file.path);
      const type = FILE_TYPES.find((t) => startsWith(bytes, t.magic) && t.ext.test(name));
      if (!type) throw new HttpError(415, 'รองรับเฉพาะไฟล์ .pdf, .jpg, .jpeg หรือ .png และนามสกุลไฟล์ต้องตรงกับเนื้อไฟล์', undefined, 'FILE_TYPE_NOT_ALLOWED');
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      await rename(file.path, stored);
      return await this.repo.add(activityId, by, { name, note: note || null, storageKey: file.filename, mimeType: type.mimeType, size: file.size, sha256 });
    } catch (err) {
      await Promise.all([rm(file.path, { force: true }), rm(stored, { force: true })]);
      throw err;
    }
  }

  async open(by: string, fileId: number) {
    const file = isId(fileId) ? await this.repo.find(fileId) : null;
    if (!file) throw new HttpError(404, 'ไม่พบไฟล์หลักฐาน');
    await this.mustOwn(by, file.activityId);
    return file;
  }

  // DR-02, SRS ภาคผนวก ง: organizer only; a delegated recorder sees the evidence text on the attendance sheet, not these files
  async mustOwn(by: string, activityId: number) {
    const owner = isId(activityId) ? await this.activities.organizerOf(activityId) : null;
    if (!owner) throw new HttpError(404, 'ไม่พบกิจกรรม');
    if (owner !== by) throw new HttpError(403, 'ดูและแนบหลักฐานได้เฉพาะกิจกรรมที่คุณรับผิดชอบ');
  }
}

const invalid = (field: string, message: string) => new HttpError(400, message, { [field]: message }, 'VALIDATION_ERROR');
