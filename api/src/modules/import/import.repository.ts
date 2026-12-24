import type pg from 'pg';
import { inTransaction, type Db } from '../../db.js';
import type { RowError } from '../../partner-error.js';
import type { Envelope, Item } from './import.validation.js';

export type Result = { accepted_count: number; rejected_count: number; errors: RowError[]; sample: object[] };
export type Batch = {
  id: number; sourceSystem: string; batchId: string; interfaceId: string; status: 'preview' | 'committed' | 'rejected';
  payload: Envelope; checksum: string; result: Result; receivedAt: Date; committedAt: Date | null;
};

const BATCH = `id, source_system AS "sourceSystem", batch_id AS "batchId", interface_id AS "interfaceId", status, payload, checksum, result, received_at AS "receivedAt", committed_at AS "committedAt"`;

export class ImportRepository {
  constructor(private db: Db) {}

  // TBD-01: read on every request, so taking the right away works at once
  async canImport(ref: string) {
    return !!(await this.db.query('SELECT 1 FROM accounts WHERE ref = $1 AND can_import', [ref])).rowCount;
  }

  async find(id: number): Promise<Batch | null> {
    return (await this.db.query(`SELECT ${BATCH} FROM import_batches WHERE id = $1`, [id])).rows[0] ?? null;
  }

  // null when this (source, batch_id) is already here
  async add(e: Envelope, checksum: string, result: Result): Promise<Batch | null> {
    return (await this.db.query(`INSERT INTO import_batches (source_system, batch_id, interface_id, payload, checksum, result) VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT DO NOTHING RETURNING ${BATCH}`, [e.source_system, e.batch_id, e.interface_id, e, checksum, result])).rows[0] ?? null;
  }

  async byKey(sourceSystem: string, batchId: string): Promise<Batch | null> {
    return (await this.db.query(`SELECT ${BATCH} FROM import_batches WHERE source_system = $1 AND batch_id = $2`, [sourceSystem, batchId])).rows[0] ?? null;
  }

  // The same preview sent again: checked against the data of now, and its 24 hours start over
  async refresh(id: number, result: Result): Promise<Batch> {
    return (await this.db.query(`UPDATE import_batches SET result = $2, received_at = now() WHERE id = $1 AND status = 'preview' RETURNING ${BATCH}`, [id, result])).rows[0]
      ?? (await this.find(id));
  }

  async saved(e: Envelope, c: Db | pg.PoolClient = this.db): Promise<(Item & { sourceSystem: string })[]> {
    return (await c.query(`
      SELECT kind, code, version, label, parent_code AS "parentCode", to_char(valid_from, 'YYYY-MM-DD') AS "validFrom", to_char(valid_to, 'YYYY-MM-DD') AS "validTo",
             source_system AS "sourceSystem", source_record_id AS "sourceRecordId", source_record_version AS "sourceRecordVersion"
      FROM reference_items WHERE (kind = 'improvement') = ($1 = 'IF09')`, [e.interface_id])).rows;
  }

  // P5-CFR01.03, P5-CFR01.04: everything or nothing. `check` throws when the batch may not be committed; commits run one at a time.
  commit(id: number, by: string, check: (batch: Batch, c: pg.PoolClient) => Promise<Item[]>): Promise<Batch> {
    return inTransaction(this.db, async (c) => {
      await c.query('LOCK TABLE reference_items IN SHARE ROW EXCLUSIVE MODE');
      const batch: Batch = (await c.query(`SELECT ${BATCH} FROM import_batches WHERE id = $1 FOR UPDATE`, [id])).rows[0];
      if (batch.status === 'committed') return batch;
      const items = await check(batch, c);
      await c.query(`
        INSERT INTO reference_items (kind, code, version, label, parent_code, valid_from, valid_to, source_system, source_record_id, source_record_version, batch_pk)
        SELECT kind, code, version, label, "parentCode", "validFrom", "validTo", $2, "sourceRecordId", "sourceRecordVersion", $3
        FROM jsonb_to_recordset($1::jsonb) AS x(kind text, code text, version text, label text, "parentCode" text, "validFrom" date, "validTo" date, "sourceRecordId" text, "sourceRecordVersion" int)`,
        [JSON.stringify(items), batch.sourceSystem, id]);
      await c.query(`INSERT INTO audit_log (actor_ref, action, target) VALUES ($1, 'commit_import', $2)`, [by, `import_batch:${id}`]);
      return (await c.query(`UPDATE import_batches SET status = 'committed', committed_by = $2, committed_at = now() WHERE id = $1 RETURNING ${BATCH}`, [id, by])).rows[0];
    });
  }
}
