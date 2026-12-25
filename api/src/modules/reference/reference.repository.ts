import type { Db } from '../../db.js';

export type Item = { kind: string; code: string; version: string; label: string; parentCode: string | null; validFrom: string | null; validTo: string | null };

export class ReferenceRepository {
  constructor(private db: Db) {}

  // Everything committed from IF01, newest first
  async items(): Promise<Item[]> {
    return (await this.db.query(`
      SELECT kind, code, version, label, parent_code AS "parentCode", to_char(valid_from, 'YYYY-MM-DD') AS "validFrom", to_char(valid_to, 'YYYY-MM-DD') AS "validTo"
      FROM reference_items WHERE kind IN ('term', 'course', 'PLO', 'CLO') ORDER BY id DESC`)).rows;
  }
}
