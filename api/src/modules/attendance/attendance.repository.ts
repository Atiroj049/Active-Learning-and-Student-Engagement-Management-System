import { inTransaction, type Db } from '../../db.js';
import type { Range } from '../reference/reference.service.js';

export const bangkokTime = (d: Date) => d.toLocaleTimeString('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' });

export type Entry = { attended: boolean; evidence: string; hours: number };

const ROW = `r.student_ref AS "studentRef", acc.display_name AS "displayName",
  t.attended, t.evidence, t.hours, t.source, CASE WHEN t.day IS NULL THEN 'pending' ELSE 'verified' END AS status`;

export class AttendanceRepository {
  constructor(private db: Db) {}

  async day(activityId: number, day: string): Promise<{ maxHours: number | null; countsHours: boolean } | null> {
    return (await this.db.query(`
      SELECT d.max_hours AS "maxHours", a.counts_hours AS "countsHours"
      FROM activity_days d JOIN activities a ON a.id = d.activity_id WHERE d.activity_id = $1 AND d.day = $2`, [activityId, day])).rows[0] ?? null;
  }

  async isRegistered(activityId: number, studentRef: string) {
    return !!(await this.db.query('SELECT 1 FROM registrations WHERE activity_id = $1 AND student_ref = $2', [activityId, studentRef])).rowCount;
  }

  // Every registered student for one activity day; no attendance row yet = รอตรวจสอบ.
  async sheet(activityId: number, day: string) {
    return (await this.db.query(`
      SELECT ${ROW} FROM registrations r JOIN accounts acc ON acc.ref = r.student_ref
      LEFT JOIN attendance t ON t.activity_id = r.activity_id AND t.student_ref = r.student_ref AND t.day = $2
      WHERE r.activity_id = $1 ORDER BY r.student_ref`, [activityId, day])).rows;
  }

  // Insert, or replace the current value and log old/new (ADR-03, FR03.03). 'reason_required' leaves the row as it was.
  save(activityId: number, studentRef: string, day: string, e: Entry, by: string, reason: string): Promise<'saved' | 'unchanged' | 'reason_required' | 'over_max'> {
    return inTransaction(this.db, async (c) => {
      const key = [activityId, studentRef, day];
      // The limit may have been lowered since the caller read it; the lock keeps it still until this save ends (P5-FR01.07)
      await c.query('SELECT 1 FROM activities WHERE id = $1 FOR SHARE', [activityId]);
      const limit = (await c.query(`SELECT CASE WHEN a.counts_hours THEN d.max_hours ELSE 0 END AS max
        FROM activities a JOIN activity_days d ON d.activity_id = a.id WHERE a.id = $1 AND d.day = $2`, [activityId, day])).rows[0];
      if (e.hours > limit?.max) return 'over_max';
      const old = (await c.query('SELECT attended, evidence, hours FROM attendance WHERE activity_id = $1 AND student_ref = $2 AND day = $3 FOR UPDATE', key)).rows[0];
      if (!old) {
        await c.query('INSERT INTO attendance (activity_id, student_ref, day, attended, evidence, hours, recorded_by) VALUES ($1, $2, $3, $4, $5, $6, $7)',
          [...key, e.attended, e.evidence, e.hours, by]);
        return 'saved';
      }
      if (old.attended === e.attended && old.evidence === e.evidence && old.hours === e.hours) return 'unchanged';
      if (!reason) return 'reason_required';
      await c.query(`INSERT INTO attendance_history (activity_id, student_ref, day, old_attended, old_evidence, old_hours,
          new_attended, new_evidence, new_hours, reason, changed_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [...key, old.attended, old.evidence, old.hours, e.attended, e.evidence, e.hours, reason, by]);
      await c.query(`UPDATE attendance SET attended = $4, evidence = $5, hours = $6, recorded_by = $7, recorded_at = now(), source = 'manual' WHERE activity_id = $1 AND student_ref = $2 AND day = $3`,
        [...key, e.attended, e.evidence, e.hours, by]);
      return 'saved';
    });
  }

  async displayName(ref: string): Promise<string> {
    return (await this.db.query('SELECT display_name FROM accounts WHERE ref = $1', [ref])).rows[0]?.display_name ?? ref;
  }

  async activityName(id: number): Promise<string | null> {
    return (await this.db.query('SELECT name FROM activities WHERE id = $1', [id])).rows[0]?.name ?? null;
  }

  // The student's own check-in per activity day, shown beside the E-ticket (wireframe 12)
  async myDays(activityId: number, studentRef: string) {
    return (await this.db.query(`
      SELECT to_char(d.day, 'YYYY-MM-DD') AS day, t.attended, t.source, to_char(t.recorded_at AT TIME ZONE 'Asia/Bangkok', 'HH24:MI') AS "recordedAt",
             CASE WHEN t.day IS NULL THEN 'pending' ELSE 'verified' END AS status
      FROM activity_days d LEFT JOIN attendance t ON t.activity_id = d.activity_id AND t.day = d.day AND t.student_ref = $2
      WHERE d.activity_id = $1 ORDER BY d.day`, [activityId, studentRef])).rows;
  }

  // CR-8: a valid scan inserts a verified row; an existing row for that day wins (same-day re-scan adds nothing).
  async scanCheckIn(activityId: number, studentRef: string, day: string, e: Entry, by: string): Promise<{ inserted: boolean; recordedAt: string }> {
    const { rows } = await this.db.query(`
      WITH ins AS (
        INSERT INTO attendance (activity_id, student_ref, day, attended, evidence, hours, recorded_by, source)
        VALUES ($1, $2, $3, $4, $5, $6, $7, 'scan') ON CONFLICT DO NOTHING RETURNING recorded_at)
      SELECT true AS inserted, recorded_at FROM ins
      UNION ALL SELECT false, recorded_at FROM attendance WHERE activity_id = $1 AND student_ref = $2 AND day = $3 AND NOT EXISTS (SELECT 1 FROM ins)`,
      [activityId, studentRef, day, e.attended, e.evidence, e.hours, by]);
    // Two recorders scanning the same ticket at once: the loser sees neither row in its snapshot, so report a duplicate.
    const row = rows[0] ?? { inserted: false, recorded_at: new Date() };
    return { inserted: row.inserted, recordedAt: bangkokTime(row.recorded_at) };
  }

  // "ไม่ตรงกับบัตร": only a row that still holds its scan value can be undone; edited/manual rows go through edit-with-reason.
  async undoScan(activityId: number, studentRef: string, day: string): Promise<'deleted' | 'not_scan' | 'none'> {
    const key = [activityId, studentRef, day];
    if ((await this.db.query(`DELETE FROM attendance WHERE activity_id = $1 AND student_ref = $2 AND day = $3 AND source = 'scan'`, key)).rowCount) return 'deleted';
    return (await this.db.query('SELECT 1 FROM attendance WHERE activity_id = $1 AND student_ref = $2 AND day = $3', key)).rowCount ? 'not_scan' : 'none';
  }

  // P5-FR04.03: students recorded as attending on at least one day
  async attendees(activityId: number, studentRef?: string): Promise<{ studentRef: string; displayName: string }[]> {
    return (await this.db.query(`
      SELECT ref AS "studentRef", display_name AS "displayName" FROM accounts
      WHERE ref IN (SELECT student_ref FROM attendance WHERE activity_id = $1 AND attended) AND ($2::text IS NULL OR ref = $2) ORDER BY ref`,
      [activityId, studentRef ?? null])).rows;
  }

  // P5-FR05.01, P5-FR05.05: attendedCount and totalHours are null while nothing is recorded
  async totals(activityId: number) {
    return (await this.db.query(`
      SELECT r.n AS "registeredCount", CASE WHEN count(t.day) > 0 THEN count(DISTINCT t.student_ref) FILTER (WHERE t.attended) END::int AS "attendedCount",
             (r.n * (SELECT count(*) FROM activity_days WHERE activity_id = $1) - count(t.day))::int AS "pendingCount", sum(t.hours)::int AS "totalHours"
      FROM (SELECT count(*)::int AS n FROM registrations WHERE activity_id = $1) r LEFT JOIN attendance t ON t.activity_id = $1 GROUP BY r.n`, [activityId])).rows[0];
  }

  // P5-CFR03.02: every registered student with one entry per activity day, null while it is not recorded
  async roster(activityId: number): Promise<{ days: string[]; rows: { studentRef: string; displayName: string; days: ({ attended: boolean; hours: number } | null)[] }[] }> {
    const days = (await this.db.query(`SELECT to_char(day, 'YYYY-MM-DD') AS day FROM activity_days WHERE activity_id = $1 ORDER BY day`, [activityId])).rows.map((r) => r.day);
    const { rows } = await this.db.query(`
      SELECT r.student_ref AS "studentRef", acc.display_name AS "displayName",
             json_agg(CASE WHEN t.day IS NOT NULL THEN json_build_object('attended', t.attended, 'hours', t.hours) END ORDER BY d.day) AS days
      FROM registrations r JOIN accounts acc ON acc.ref = r.student_ref JOIN activity_days d ON d.activity_id = r.activity_id
      LEFT JOIN attendance t ON t.activity_id = r.activity_id AND t.student_ref = r.student_ref AND t.day = d.day
      WHERE r.activity_id = $1 GROUP BY r.student_ref, acc.display_name ORDER BY r.student_ref`, [activityId]);
    return { days, rows };
  }

  // P5-FR05.03: one row per student over the activities of this organizer. sum() is null while nothing is verified (P5-FR05.05).
  async hoursByStudent(organizerRef: string, { from, to }: Range) {
    return (await this.db.query(`
      SELECT r.student_ref AS "studentRef", acc.display_name AS "displayName", sum(t.hours)::int AS "verifiedHours", count(*) FILTER (WHERE t.day IS NULL)::int AS "pendingCount"
      FROM activities a JOIN activity_days d ON d.activity_id = a.id JOIN registrations r ON r.activity_id = a.id JOIN accounts acc ON acc.ref = r.student_ref
      LEFT JOIN attendance t ON t.activity_id = r.activity_id AND t.student_ref = r.student_ref AND t.day = d.day
      WHERE a.organizer_ref = $1 AND d.day BETWEEN $2 AND $3 GROUP BY r.student_ref, acc.display_name ORDER BY r.student_ref`, [organizerRef, from, to])).rows;
  }

  async history(activityId: number, studentRef?: string) {
    return (await this.db.query(`
      SELECT h.student_ref AS "studentRef", s.display_name AS "displayName", to_char(h.day, 'YYYY-MM-DD') AS day,
             json_build_object('attended', h.old_attended, 'evidence', h.old_evidence, 'hours', h.old_hours) AS old,
             json_build_object('attended', h.new_attended, 'evidence', h.new_evidence, 'hours', h.new_hours) AS new,
             h.reason, h.changed_by AS "changedBy", b.display_name AS "changedByName", h.changed_at AS "changedAt"
      FROM attendance_history h JOIN accounts s ON s.ref = h.student_ref JOIN accounts b ON b.ref = h.changed_by
      WHERE h.activity_id = $1 AND ($2::text IS NULL OR h.student_ref = $2) ORDER BY h.id DESC`, [activityId, studentRef ?? null])).rows;
  }

  // FR03.04–FR03.06: one row per registered activity day; only verified rows count toward the total.
  async myHours(studentRef: string, { from, to }: Range) {
    const rows = (await this.db.query(`
      SELECT a.id AS "activityId", a.name AS "activityName", a.counts_hours AS "countsHours", to_char(d.day, 'YYYY-MM-DD') AS day, ${ROW}
      FROM registrations r JOIN accounts acc ON acc.ref = r.student_ref JOIN activities a ON a.id = r.activity_id
      JOIN activity_days d ON d.activity_id = r.activity_id
      LEFT JOIN attendance t ON t.activity_id = r.activity_id AND t.student_ref = r.student_ref AND t.day = d.day
      WHERE r.student_ref = $1 AND d.day BETWEEN $2 AND $3 ORDER BY d.day DESC, a.id`, [studentRef, from, to])).rows
      .map(({ studentRef: _s, displayName: _d, ...row }) => row);
    const verified = rows.filter((r) => r.status === 'verified');
    return { totalHours: verified.reduce((sum, r) => sum + r.hours, 0), pendingCount: rows.length - verified.length, rows };
  }
}
