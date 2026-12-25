import { checksumOf } from '../../canonical-json.js';
import { HttpError } from '../../http-error.js';
import { PartnerError } from '../../partner-error.js';
import type { Account } from '../access/account-source.js';
import { mustHaveScope, type Partner } from '../access/api-key.js';
import { isId } from '../activity/activity.service.js';
import { checkRecords, envelopeErrors, type Envelope } from './import.validation.js';
import type { Batch, ImportRepository, Result } from './import.repository.js';

const MAX_RECORDS = 5000;
const PREVIEW_HOURS = 24;
const invalid = (message: string, errors: ConstructorParameters<typeof PartnerError>[3] = []) => new PartnerError(422, message, 'PACK_INVALID', errors);

export class ImportService {
  constructor(private repo: ImportRepository) {}

  async mustImport(user: Account) {
    if (user.role !== 'organizer' || !(await this.repo.canImport(user.ref))) throw new HttpError(403, 'บัญชีนี้ไม่มีสิทธิ์นำเข้าข้อมูลอ้างอิง');
  }

  // Saves a preview; the reference data in use does not change (P5-CFR01.02)
  async preview(body: unknown, partner?: Partner): Promise<{ created: boolean; receipt: object }> {
    if (Array.isArray((body as { records?: unknown } | null)?.records) && (body as { records: unknown[] }).records.length > MAX_RECORDS) {
      throw new PartnerError(413, `รับได้ไม่เกิน ${MAX_RECORDS.toLocaleString('en-US')} records ต่อชุด`, 'LIMIT_EXCEEDED');
    }
    const errors = envelopeErrors(body);
    const e = body as Envelope;
    if (!errors.length && partner && e.source_system !== partner.partner) errors.push({ field: 'source_system', message: `API Key นี้ส่งได้เฉพาะในชื่อ ${partner.partner}` });
    if (errors.length) throw invalid(`ชุดข้อมูลไม่ถูกต้อง: ${errors[0].field} ${errors[0].message}`, errors);
    if (partner) mustHaveScope(partner, `imports:preview:${e.interface_id}`);

    // The export time is left out: the same data exported again is still the same batch
    const checksum = checksumOf({ ...e, exported_at: undefined });
    const result = await this.check(e);
    const added = await this.repo.add(e, checksum, result);
    if (added) return { created: true, receipt: receiptOf(added) };
    const old = (await this.repo.byKey(e.source_system, e.batch_id))!;
    if (old.checksum !== checksum) throw new PartnerError(409, `batch ${e.source_system} / ${e.batch_id} เคยนำเข้าแล้วด้วยเนื้อหาอื่น`, 'BATCH_CONFLICT');
    return { created: false, receipt: receiptOf(await this.repo.refresh(old.id, result)) };
  }

  async get(id: number, partner?: Partner) {
    const batch = isId(id) ? await this.repo.find(id) : null;
    if (!batch || (partner && batch.sourceSystem !== partner.partner)) throw new HttpError(404, 'ไม่พบ batch นี้');
    return receiptOf(batch);
  }

  // P5-CFR01.03: the checksum, the age and every record are checked again inside the transaction
  async commit(by: string, id: number, checksum: unknown) {
    await this.get(id);
    return receiptOf(await this.repo.commit(id, by, async (batch, c) => {
      if (checksum !== batch.checksum) throw invalid('checksum ไม่ตรงกับชุดที่ตรวจไว้ กรุณาเปิดตัวอย่างใหม่');
      if (Date.now() - batch.receivedAt.getTime() > PREVIEW_HOURS * 3_600_000) throw invalid(`ตัวอย่างนี้เกิน ${PREVIEW_HOURS} ชั่วโมงแล้ว กรุณาส่งชุดเดิมเข้ามาตรวจใหม่`);
      const { errors, rejected, fresh } = checkRecords(batch.payload, await this.repo.saved(batch.payload, c));
      if (rejected) throw invalid(`ยืนยันนำเข้าไม่ได้: มี ${rejected} รายการต้องแก้ไข`, errors);
      return fresh;
    }));
  }

  private async check(e: Envelope): Promise<Result> {
    const { accepted, rejected, errors, items } = checkRecords(e, await this.repo.saved(e));
    return {
      accepted_count: accepted, rejected_count: rejected, errors,
      sample: items.slice(0, 20).map((i) => ({ kind: i.kind, code: i.code, version: i.version, label: i.label, parent_code: i.parentCode, valid_from: i.validFrom, valid_to: i.validTo })),
    };
  }
}

const receiptOf = (b: Batch) => ({
  import_batch_id: String(b.id), batch_id: b.batchId, source_system: b.sourceSystem, interface_id: b.interfaceId, status: b.status, checksum: b.checksum,
  received_at: b.receivedAt, committed_at: b.committedAt, ...b.result,
});
