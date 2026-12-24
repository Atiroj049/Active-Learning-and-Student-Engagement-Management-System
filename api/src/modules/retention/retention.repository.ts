import { inTransaction, type Db } from '../../db.js';
import { FileTrash } from '../../file-trash.js';

export type PurgeCounts = { registrations: number; attendance: number; reflectionAnswers: number; evidenceFiles: number };

export class RetentionRepository {
  constructor(private db: Db) {}

  // DR-04. null = not due yet. Reports stay: their snapshot has no student in it. Deleting a registration also deletes its attendance, history and answer.
  purge(activityId: number, by: string, today: string, days: number): Promise<{ deletedAt: Date; counts: PurgeCounts } | null> {
    return inTransaction(this.db, async (c) => {
      await c.query('SELECT 1 FROM activities WHERE id = $1 FOR UPDATE', [activityId]);
      const due = (await c.query('SELECT max(day) + $3::int <= $2::date AS due FROM activity_days WHERE activity_id = $1', [activityId, today, days])).rows[0].due;
      if (!due) return null;
      const count = async (table: string) => (await c.query(`SELECT count(*)::int AS n FROM ${table} WHERE activity_id = $1`, [activityId])).rows[0].n;
      const attendance = await count('attendance'), reflectionAnswers = await count('reflection_answers');
      await c.query('DELETE FROM report_evidence WHERE evidence_id IN (SELECT id FROM evidence_files WHERE activity_id = $1)', [activityId]);
      const files = (await c.query('DELETE FROM evidence_files WHERE activity_id = $1 RETURNING storage_key', [activityId])).rows.map((r) => r.storage_key);
      await FileTrash.add(c, files);
      const registrations = (await c.query('DELETE FROM registrations WHERE activity_id = $1', [activityId])).rowCount!;
      await c.query('DELETE FROM activity_pins WHERE activity_id = $1', [activityId]);
      await c.query('DELETE FROM activity_recorders WHERE activity_id = $1', [activityId]);
      await c.query('UPDATE activities SET registration_open = false, updated_at = now() WHERE id = $1', [activityId]);
      const { at } = (await c.query(`INSERT INTO audit_log (actor_ref, action, target) VALUES ($1, 'purge_personal_data', $2) RETURNING at`, [by, `activity:${activityId}`])).rows[0];
      return { deletedAt: at, counts: { registrations, attendance, reflectionAnswers, evidenceFiles: files.length } };
    });
  }
}
