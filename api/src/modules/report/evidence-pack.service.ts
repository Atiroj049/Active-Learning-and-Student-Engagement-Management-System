import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { checksumOf } from '../../canonical-json.js';
import { HttpError } from '../../http-error.js';
import { PartnerError, type RowError } from '../../partner-error.js';
import { bangkokDay } from '../../thai-time.js';
import type { ReferenceService } from '../reference/reference.service.js';
import { PushError, type P1P2Client } from './p1p2.client.js';
import type { Envelope, Pack, Report, ReportRepository } from './report.repository.js';
import type { ReportService } from './report.service.js';

const EXTENSION: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
const fileId = (id: number) => `EV-${String(id).padStart(6, '0')}`;

// IF05: builds the pack from the certified snapshot only (DR-03) and sends it to P1P2, or hands it out as a file
export class EvidencePackService {
  constructor(private repo: ReportRepository, private reports: ReportService, private reference: ReferenceService, private privateDir: string, private p1p2: P1P2Client | null) {}

  async export(by: string, reportId: number, body: unknown) {
    const { delivery = 'push' } = (body ?? {}) as { delivery?: unknown };
    if (delivery !== 'push' && delivery !== 'file') throw new HttpError(400, 'delivery ต้องเป็น push หรือ file', { delivery: 'ต้องเป็น push หรือ file' });
    const report = await this.reports.get(by, reportId);
    if (report.status === 'draft') throw new HttpError(409, 'ต้องตรวจรับรองรายงานก่อนส่งชุดหลักฐาน', undefined, 'REPORT_NOT_CERTIFIED');
    if (report.status === 'certified') await this.deliver(report, delivery === 'push' ? this.p1p2 : null);
    const [pack, { exportedAt }] = await Promise.all([this.repo.pack({ reportId }), this.reports.get(by, reportId)]);
    const record = pack!.envelope.records[0];
    return { batchId: pack!.batchId, reportId, sourceRecordId: record.source_record_id, sourceRecordVersion: record.source_record_version, exportedAt, partnerReceipt: pack!.partnerReceipt ?? undefined };
  }

  private async deliver(report: Report, partner: P1P2Client | null) {
    const envelope = envelopeOf(report);
    const pack = await this.repo.startPack(report.id, partner ? 'push' : 'file', envelope, checksumOf(envelope));
    try {
      const files = await this.files(pack);
      await this.repo.finishPack(report.id, partner ? await partner.push(pack.envelope, files) : null);
    } catch (err) {
      // P5-FR06.05: the report stays certified
      const reason = err instanceof PushError || err instanceof HttpError ? err.message : 'สร้างชุดหลักฐานไม่สำเร็จ กรุณาลองใหม่';
      if (!(err instanceof PushError || err instanceof HttpError)) console.error(`export of report ${report.id} failed`, err);
      await this.repo.failPack(report.id, reason);
      throw new HttpError(500, `ส่งออกชุดหลักฐานไม่สำเร็จ: ${reason}`, undefined, 'EXPORT_FAILED');
    }
  }

  // `owner` is null for the partner, who may read any pack that was handed out
  async batch(owner: string | null, batchId: string): Promise<Pack> {
    const pack = await this.repo.pack({ batchId });
    if (pack && owner !== null) await this.reports.get(owner, pack.reportId);
    if (!pack || pack.status !== 'sent') throw new HttpError(404, 'ไม่พบ batch นี้');
    return pack;
  }

  async zip(pack: Pack): Promise<Uint8Array> {
    const files = await this.files(pack);
    return zipSync({ 'envelope.json': strToU8(JSON.stringify(pack.envelope, null, 2)), ...Object.fromEntries(files.map((f) => [`files/${f.name}`, new Uint8Array(f.bytes)])) }, { level: 0 });
  }

  // The fallback for a partner that pulls: every handed-out report of one academic year, as one envelope
  async pull(query: Record<string, unknown>): Promise<Envelope> {
    const errors: RowError[] = [];
    const text = (field: string, ok: (v: string) => boolean, message: string) => {
      const v = query[field];
      if (v === undefined) return undefined;
      if (typeof v !== 'string' || !ok(v)) errors.push({ field, message });
      return v as string;
    };
    const academicYear = text('academic_year_id', (v) => /^AY\d{4}$/.test(v), 'ต้องเป็นรูปแบบ AY ตามด้วยปี พ.ศ. เช่น AY2569');
    const term = text('term_id', (v) => /^[\w-]{1,20}$/.test(v), 'รหัสภาคการศึกษาไม่ถูกต้อง');
    const since = text('since', (v) => /^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$/.test(v) && !Number.isNaN(Date.parse(v)), 'ต้องเป็นวันเวลาแบบ ISO 8601 พร้อมเขตเวลา');
    if (errors.length) throw new PartnerError(422, 'พารามิเตอร์ไม่ถูกต้อง', 'VALIDATION_ERROR', errors);
    const year = academicYear ?? (await this.reference.currentTerm()).academicYear;
    const packs = await this.repo.sentPacks({ academicYear: year, term, since: since ? new Date(since) : undefined });
    const now = new Date().toISOString();
    return {
      schema_version: '1.0', interface_id: 'IF05', source_system: 'P5', target_system: 'P1P2', batch_id: `P5-IF05-PULL-${now.replace(/\D/g, '')}`, exported_at: now,
      period: { academic_year_id: year, term_id: term ?? null }, records: packs.flatMap((p) => p.records),
      attachments: [...new Map(packs.flatMap((p) => p.attachments).map((a) => [a.source_file_id, a])).values()],
    };
  }

  private async files(pack: Pack) {
    const rows = await this.repo.packFiles(pack.reportId);
    if (rows.length < pack.envelope.attachments.length) throw new HttpError(404, 'ไฟล์หลักฐานของรายงานนี้ถูกลบตามระยะเก็บรักษาแล้ว');
    return Promise.all(rows.map(async (f) => ({
      id: fileId(f.id), name: `${fileId(f.id)}.${EXTENSION[f.mimeType]}`, mimeType: f.mimeType, bytes: await readFile(path.join(this.privateDir, f.storageKey)),
    })));
  }
}

function envelopeOf({ id, version, dataAsOf, certifiedAt, snapshot: { period, activity: a, totals, outcome, evidence } }: Report): Envelope {
  const now = new Date();
  const recordId = `P5-ACT-${String(a.id).padStart(6, '0')}`;
  // Unknown stays null and says why; 0 would read as a real count
  const nullable = {
    target_count: [a.capacity, 'กิจกรรมนี้ไม่ได้กำหนดจำนวนเป้าหมาย'],
    attended: [totals.attendedCount, 'ยังไม่มีการบันทึกการเข้าร่วม'],
    reflection_received: [totals.reflectionCount, 'ยังไม่เปิดรับ Reflection'],
    outcome_result: [outcome?.result || null, 'ผู้จัดยังไม่บันทึกผลตามเป้าหมาย'],
    reflection_summary: [outcome?.reflectionSummary || null, 'ผู้จัดยังไม่บันทึกข้อความสรุป Reflection'],
  } as const;
  return {
    schema_version: '1.0', interface_id: 'IF05', source_system: 'P5', target_system: 'P1P2',
    batch_id: `P5-IF05-${bangkokDay(now).replaceAll('-', '')}-${id}`, exported_at: now.toISOString(), period,
    records: [{
      source_record_id: recordId, source_record_version: version,
      data: {
        activity_id: recordId, activity_name: a.name, activity_type: a.activityType, activity_dates: a.days.map((d) => d.day), counts_hours: a.countsHours, objectives: a.goal,
        outcome_refs: a.outcomes.map((o) => ({ kind: o.kind, code: o.code, version: o.version, course_code: o.courseCode })),
        registered: totals.registeredCount, ...Object.fromEntries(Object.entries(nullable).map(([k, [value]]) => [k, value])),
        certified_at: certifiedAt, data_as_of: dataAsOf, file_refs: evidence.map((f) => fileId(f.id)),
        missing_reason: Object.fromEntries(Object.entries(nullable).filter(([, [value]]) => value === null).map(([k, [, why]]) => [k, why])),
      },
    }],
    attachments: evidence.map((f) => ({ source_file_id: fileId(f.id), sha256: f.sha256, media_type: f.mimeType, size_bytes: f.size })),
  };
}
