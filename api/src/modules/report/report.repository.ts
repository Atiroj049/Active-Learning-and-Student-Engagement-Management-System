import type pg from 'pg';
import { inTransaction, type Db } from '../../db.js';
import type { Period, Snapshot } from './report.service.js';

export type Report = {
  id: number; activityId: number; version: number; status: 'draft' | 'certified' | 'exported'; dataAsOf: Date; checksum: string; snapshot: Snapshot;
  certifiedBy: string | null; certifiedByName: string | null; certifiedAt: Date | null; exportedAt: Date | null; createdAt: Date;
  pack: { batchId: string; channel: 'push' | 'file'; status: 'pending' | 'sent' | 'failed'; lastError: string | null } | null;
};
export type Attachment = { source_file_id: string; sha256: string; media_type: string; size_bytes: number };
export type Envelope = {
  schema_version: '1.0'; interface_id: 'IF05'; source_system: 'P5'; target_system: 'P1P2'; batch_id: string; exported_at: string; period: Period;
  records: { source_record_id: string; source_record_version: number; data: object }[]; attachments: Attachment[];
};
export type Pack = { batchId: string; reportId: number; activityId: number; envelope: Envelope; partnerReceipt: object | null; status: string };

const REPORT = `r.id, r.activity_id AS "activityId", r.version, r.status, r.data_as_of AS "dataAsOf", r.checksum, r.snapshot,
  r.certified_by AS "certifiedBy", acc.display_name AS "certifiedByName", r.certified_at AS "certifiedAt", r.exported_at AS "exportedAt", r.created_at AS "createdAt",
  CASE WHEN p.batch_id IS NOT NULL THEN json_build_object('batchId', p.batch_id, 'channel', p.channel, 'status', p.status, 'lastError', p.last_error) END AS pack
  FROM report_versions r LEFT JOIN accounts acc ON acc.ref = r.certified_by LEFT JOIN evidence_packs p ON p.report_id = r.id`;

export class ReportRepository {
  constructor(private db: Db) {}

  async list(activityId: number): Promise<Report[]> {
    return (await this.db.query(`SELECT ${REPORT} WHERE r.activity_id = $1 ORDER BY r.version DESC`, [activityId])).rows;
  }

  async find(id: number): Promise<Report | null> {
    return (await this.db.query(`SELECT ${REPORT} WHERE r.id = $1`, [id])).rows[0] ?? null;
  }

  // The lock on the activity row lets one report at a time pick the next version
  create(activityId: number, by: string, dataAsOf: Date, snapshot: Snapshot, checksum: string): Promise<number> {
    return inTransaction(this.db, async (c) => {
      await c.query('SELECT 1 FROM activities WHERE id = $1 FOR UPDATE', [activityId]);
      const { id } = (await c.query(`
        INSERT INTO report_versions (activity_id, version, data_as_of, snapshot, checksum, created_by)
        SELECT $1, coalesce(max(version), 0) + 1, $2, $3, $4, $5 FROM report_versions WHERE activity_id = $1 RETURNING id`,
        [activityId, dataAsOf, snapshot, checksum, by])).rows[0];
      await c.query('INSERT INTO report_evidence (report_id, evidence_id) SELECT $1, unnest($2::int[])', [id, snapshot.evidence.map((f) => f.id)]);
      return id;
    });
  }

  // P5-FR06.02: false when the report is no longer a draft
  async certify(id: number, by: string) {
    return !!(await this.db.query(`UPDATE report_versions SET status = 'certified', certified_by = $2, certified_at = now() WHERE id = $1 AND status = 'draft'`, [id, by])).rowCount;
  }

  async pack(where: { reportId: number } | { batchId: string }, c: Db | pg.PoolClient = this.db): Promise<Pack | null> {
    const [column, value] = 'reportId' in where ? ['p.report_id', where.reportId] : ['p.batch_id', where.batchId];
    return (await c.query(`
      SELECT p.batch_id AS "batchId", p.report_id AS "reportId", r.activity_id AS "activityId", p.envelope, p.partner_receipt AS "partnerReceipt", p.status
      FROM evidence_packs p JOIN report_versions r ON r.id = p.report_id WHERE ${column} = $1`, [value])).rows[0] ?? null;
  }

  // A report has one pack: a retry gets the envelope of the first try back, with the same batch_id
  async startPack(reportId: number, channel: 'push' | 'file', envelope: Envelope, checksum: string): Promise<Pack> {
    await this.db.query(`INSERT INTO evidence_packs (batch_id, report_id, channel, envelope, checksum) VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (report_id) DO UPDATE SET channel = $3 WHERE evidence_packs.status <> 'sent'`, [envelope.batch_id, reportId, channel, envelope, checksum]);
    return (await this.pack({ reportId }))!;
  }

  // P5-FR06.05: the report becomes "exported" together with its pack, or stays certified
  finishPack(reportId: number, receipt: object | null) {
    return inTransaction(this.db, async (c) => {
      await c.query(`UPDATE evidence_packs SET status = 'sent', partner_receipt = $2, last_error = NULL WHERE report_id = $1`, [reportId, receipt]);
      await c.query(`UPDATE report_versions SET status = 'exported', exported_at = now() WHERE id = $1 AND status = 'certified'`, [reportId]);
    });
  }

  async failPack(reportId: number, error: string) {
    await this.db.query(`UPDATE evidence_packs SET status = 'failed', last_error = $2 WHERE report_id = $1 AND status <> 'sent'`, [reportId, error]);
  }

  // IF05 pull: packs already sent or handed out, oldest first
  async sentPacks(f: { academicYear: string; term?: string; since?: Date }): Promise<Envelope[]> {
    return (await this.db.query(`
      SELECT p.envelope FROM evidence_packs p JOIN report_versions r ON r.id = p.report_id
      WHERE p.status = 'sent' AND p.envelope->'period'->>'academic_year_id' = $1 AND ($2::text IS NULL OR p.envelope->'period'->>'term_id' = $2)
        AND ($3::timestamptz IS NULL OR r.exported_at > $3) ORDER BY r.exported_at, r.id`, [f.academicYear, f.term ?? null, f.since ?? null])).rows.map((r) => r.envelope);
  }

  // Stored files of a pack; a file removed after the retention period is no longer in the list
  async packFiles(reportId: number): Promise<{ id: number; storageKey: string; mimeType: string }[]> {
    return (await this.db.query(`SELECT f.id, f.storage_key AS "storageKey", f.mime_type AS "mimeType" FROM report_evidence e JOIN evidence_files f ON f.id = e.evidence_id
      WHERE e.report_id = $1 ORDER BY f.id`, [reportId])).rows;
  }
}
