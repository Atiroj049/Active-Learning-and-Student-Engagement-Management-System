import { inTransaction, type Db } from '../../db.js';

export type NewEvidence = { name: string; note: string | null; storageKey: string; mimeType: string; size: number; sha256: string };

// storage_key stays inside the API (SDD 4.2). size is bigint, which pg returns as a string, so cast it: files are far below 2 GB.
const COLUMNS = `id, activity_id AS "activityId", name, mime_type AS "mimeType", size::int AS size, version, sha256, note,
  uploaded_by AS "uploadedBy", uploaded_at AS "uploadedAt"`;

export class EvidenceRepository {
  constructor(private db: Db) {}

  async list(activityId: number) {
    return (await this.db.query(`SELECT ${COLUMNS} FROM evidence_files WHERE activity_id = $1 ORDER BY uploaded_at DESC, id DESC`, [activityId])).rows;
  }

  async find(id: number): Promise<{ activityId: number; name: string; storageKey: string } | null> {
    return (await this.db.query('SELECT activity_id AS "activityId", name, storage_key AS "storageKey" FROM evidence_files WHERE id = $1', [id])).rows[0] ?? null;
  }

  add(activityId: number, by: string, f: NewEvidence) {
    return inTransaction(this.db, async (c) => {
      await c.query('SELECT 1 FROM activities WHERE id = $1 FOR UPDATE', [activityId]); // one upload at a time picks the next version
      return (await c.query(`
        INSERT INTO evidence_files (activity_id, name, version, note, storage_key, mime_type, size, sha256, uploaded_by)
        SELECT $1, $2, coalesce(max(version), 0) + 1, $3, $4, $5, $6, $7, $8 FROM evidence_files WHERE activity_id = $1 AND name = $2
        RETURNING ${COLUMNS}`,
        [activityId, f.name, f.note, f.storageKey, f.mimeType, f.size, f.sha256, by])).rows[0];
    });
  }
}
