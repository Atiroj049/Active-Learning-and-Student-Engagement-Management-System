import type pg from 'pg';
import { inTransaction, type Db } from '../../db.js';
import { FileTrash } from '../../file-trash.js';
import { HttpError } from '../../http-error.js';
import type { Search } from './activity.search.js';
import type { ActivityInput } from './activity.validation.js';

// The organizer, or an account with an active grant (P5-FR03.01, P5-FR03.09)
const canRecord = (ref: string) => `(a.organizer_ref = ${ref} OR EXISTS (SELECT 1 FROM activity_recorders g
  WHERE g.activity_id = a.id AND g.account_ref = ${ref} AND g.revoked_at IS NULL))`;

const SELECT_ACTIVITY = `
  SELECT a.id, a.organizer_ref AS "organizerRef", acc.display_name AS "organizerName", a.name, a.goal, a.description, a.poster_alt AS "posterAlt",
         a.activity_type AS "activityType", a.location, a.needs_approval AS "needsApproval",
         a.approval_ref AS "approvalRef", a.unit_activity_code AS "unitActivityCode",
         a.counts_hours AS "countsHours", a.hours_criteria_source AS "hoursCriteriaSource",
         a.capacity, a.registration_open AS "registrationOpen",
         (SELECT count(*)::int FROM registrations r WHERE r.activity_id = a.id) AS "registeredCount",
         EXISTS (SELECT 1 FROM registrations r WHERE r.activity_id = a.id AND r.student_ref = $2) AS registered,
         ${canRecord('$2')} AS "canRecord",
         (SELECT max(l.at) FROM audit_log l WHERE l.target = 'activity:' || a.id AND l.action = 'purge_personal_data') AS "personalDataDeletedAt"
  FROM activities a JOIN accounts acc ON acc.ref = a.organizer_ref`;

export class ActivityRepository {
  constructor(private db: Db) {}

  async list(viewerRef: string, only: { mine?: boolean; recording?: boolean } = {}, s: Search = {}) {
    const { rows } = await this.db.query(`
      SELECT a.id, a.name, a.activity_type AS "activityType", a.location, a.counts_hours AS "countsHours",
             a.capacity, a.registration_open AS "registrationOpen", a.organizer_ref AS "organizerRef",
             to_char(min(d.day), 'YYYY-MM-DD') AS "firstDay", to_char(max(d.day), 'YYYY-MM-DD') AS "lastDay",
             count(d.day)::int AS "dayCount", max(d.max_hours) AS "maxHoursPerDay",
             to_char(min(d.starts_at), 'HH24:MI') AS "startsAt", to_char(max(d.ends_at), 'HH24:MI') AS "endsAt",
             (SELECT count(*)::int FROM registrations r WHERE r.activity_id = a.id) AS "registeredCount",
             (SELECT count(*)::int FROM registrations r JOIN activity_days rd ON rd.activity_id = r.activity_id
                LEFT JOIN attendance t ON t.activity_id = r.activity_id AND t.student_ref = r.student_ref AND t.day = rd.day
              WHERE r.activity_id = a.id AND t.day IS NULL) AS "pendingCount",
             EXISTS (SELECT 1 FROM activity_pins p WHERE p.activity_id = a.id AND p.student_ref = $1) AS pinned,
             (SELECT json_build_object('version', v.version, 'status', v.status) FROM report_versions v WHERE v.activity_id = a.id ORDER BY v.version DESC LIMIT 1) AS "latestReport"
      FROM activities a LEFT JOIN activity_days d ON d.activity_id = a.id
      WHERE (NOT $2 OR a.organizer_ref = $1) AND (NOT $3 OR ${canRecord('$1')})
        AND ($4::text IS NULL OR a.name ILIKE '%' || $4 || '%')
        AND (num_nonnulls($5::int, $6::int, $7::int) = 0 OR EXISTS (SELECT 1 FROM activity_days s WHERE s.activity_id = a.id
          AND ($5::int IS NULL OR extract(year FROM s.day) = $5) AND ($6::int IS NULL OR extract(month FROM s.day) = $6) AND ($7::int IS NULL OR extract(day FROM s.day) = $7)))
      GROUP BY a.id ORDER BY pinned DESC, min(d.day) DESC, a.id DESC`,
      [viewerRef, only.mine ?? false, only.recording ?? false, s.q?.replace(/[\\%_]/g, '\\$&') ?? null, s.year ?? null, s.month ?? null, s.day ?? null]);
    return rows;
  }

  async get(id: number, viewerRef = '') {
    const activity = (await this.db.query(`${SELECT_ACTIVITY} WHERE a.id = $1`, [id, viewerRef])).rows[0];
    if (!activity) return null;
    const days = (await this.db.query(`
      SELECT to_char(day, 'YYYY-MM-DD') AS day, to_char(starts_at, 'HH24:MI') AS "startsAt",
             to_char(ends_at, 'HH24:MI') AS "endsAt", max_hours AS "maxHours"
      FROM activity_days WHERE activity_id = $1 ORDER BY day`, [id])).rows;
    const outcomes = (await this.db.query(`
      SELECT kind, code, version, course_code AS "courseCode" FROM activity_outcomes
      WHERE activity_id = $1 ORDER BY kind, course_code, code`, [id])).rows;
    return { ...activity, days, outcomes };
  }

  async organizerOf(id: number): Promise<string | null> {
    return (await this.db.query('SELECT organizer_ref FROM activities WHERE id = $1', [id])).rows[0]?.organizer_ref ?? null;
  }

  async create(organizerRef: string, a: ActivityInput): Promise<number> {
    return inTransaction(this.db, async (c) => {
      const { rows } = await c.query(`
        INSERT INTO activities (organizer_ref, name, goal, activity_type, location, needs_approval, approval_ref,
          unit_activity_code, counts_hours, hours_criteria_source, capacity, description)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
        [organizerRef, a.name, a.goal, a.activityType, a.location, a.needsApproval, a.approvalRef,
          a.unitActivityCode, a.countsHours, a.hoursCriteriaSource, a.capacity, a.description]);
      await this.writeChildren(c, rows[0].id, a);
      return rows[0].id;
    });
  }

  async update(id: number, a: ActivityInput): Promise<void> {
    await inTransaction(this.db, async (c) => {
      await c.query(`
        UPDATE activities SET name = $2, goal = $3, activity_type = $4, location = $5, needs_approval = $6,
          approval_ref = $7, unit_activity_code = $8, counts_hours = $9, hours_criteria_source = $10,
          capacity = $11, description = $12, updated_at = now()
        WHERE id = $1`,
        [id, a.name, a.goal, a.activityType, a.location, a.needsApproval, a.approvalRef,
          a.unitActivityCode, a.countsHours, a.hoursCriteriaSource, a.capacity, a.description]);
      // Counted after the UPDATE above has locked the activity row, so no registration can slip in between (ADR-01)
      const { count } = (await c.query('SELECT count(*)::int AS count FROM registrations WHERE activity_id = $1', [id])).rows[0];
      if (a.capacity !== null && a.capacity < count) {
        throw new HttpError(400, 'บันทึกไม่สำเร็จ: มี 1 ช่องต้องแก้ไข', { capacity: `มีผู้ลงทะเบียนแล้ว ${count} คน จำนวนรับต้องไม่น้อยกว่านี้` });
      }
      // Days are upserted so attendance keeps pointing at them; dropping a day that has attendance fails (23503).
      await c.query('DELETE FROM activity_days WHERE activity_id = $1 AND NOT (day = ANY($2::date[]))', [id, a.days.map((d) => d.day)]);
      await c.query('DELETE FROM activity_outcomes WHERE activity_id = $1', [id]);
      await this.writeChildren(c, id, a);
      // P5-FR01.07: hours already recorded must still fit. AttendanceRepository.save locks the same activity row
      const over = (await c.query(`
        SELECT to_char(t.day, 'YYYY-MM-DD') AS day, max(t.hours) AS hours FROM attendance t JOIN activity_days d USING (activity_id, day)
        WHERE t.activity_id = $1 AND t.hours > CASE WHEN $2 THEN d.max_hours ELSE 0 END GROUP BY t.day ORDER BY t.day`, [id, a.countsHours])).rows;
      if (over.length) {
        const errors = a.countsHours
          ? Object.fromEntries(over.map((o) => [`days.${a.days.findIndex((d) => d.day === o.day)}.maxHours`, `มีรายการที่บันทึกไว้แล้ว ${o.hours} ชั่วโมง ต้องไม่น้อยกว่านี้`]))
          : { countsHours: `มีรายการที่บันทึกไว้แล้วสูงสุด ${Math.max(...over.map((o) => o.hours))} ชั่วโมง จึงเลิกนับชั่วโมงไม่ได้` };
        throw new HttpError(400, `บันทึกไม่สำเร็จ: มี ${Object.keys(errors).length} ช่องต้องแก้ไข`, errors);
      }
      // P5-FR04.02 must stay true after the days move; the answer window locks the same activity row
      const early = await c.query(`SELECT 1 FROM reflection_windows w WHERE w.activity_id = $1
        AND w.opens_at < (SELECT max(day + ends_at) FROM activity_days WHERE activity_id = $1) AT TIME ZONE 'Asia/Bangkok'`, [id]);
      if (early.rowCount) {
        throw new HttpError(400, 'บันทึกไม่สำเร็จ: มี 1 ช่องต้องแก้ไข', { days: 'กิจกรรมจะจบหลังเวลาเปิดรับ Reflection กรุณาเลื่อนช่วงเปิดรับ Reflection ก่อน' });
      }
    });
  }

  async setRegistrationOpen(id: number, open: boolean): Promise<void> {
    await this.db.query('UPDATE activities SET registration_open = $2, updated_at = now() WHERE id = $1', [id, open]);
  }

  async poster(id: number): Promise<{ key: string; mimeType: string } | null> {
    return (await this.db.query('SELECT poster_key AS key, poster_mime AS "mimeType" FROM activities WHERE id = $1 AND poster_key IS NOT NULL', [id])).rows[0] ?? null;
  }

  // Replaces or removes the poster and hands the old file to the trash. False when there was none.
  setPoster(id: number, p: { key: string; mimeType: string; alt: string } | null): Promise<boolean> {
    return inTransaction(this.db, async (c) => {
      const old = (await c.query('SELECT poster_key FROM activities WHERE id = $1 FOR UPDATE', [id])).rows[0].poster_key;
      await c.query('UPDATE activities SET poster_key = $2, poster_mime = $3, poster_alt = $4, updated_at = now() WHERE id = $1', [id, p?.key ?? null, p?.mimeType ?? null, p?.alt ?? null]);
      if (old) await FileTrash.add(c, [old]);
      return !!old;
    });
  }

  private async writeChildren(c: pg.PoolClient, id: number, a: ActivityInput) {
    for (const d of a.days) {
      await c.query(`INSERT INTO activity_days (activity_id, day, starts_at, ends_at, max_hours) VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (activity_id, day) DO UPDATE SET starts_at = $3, ends_at = $4, max_hours = $5`,
        [id, d.day, d.startsAt, d.endsAt, d.maxHours]);
    }
    for (const o of a.outcomes) {
      await c.query(`INSERT INTO activity_outcomes (activity_id, kind, code, version, course_code) VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT DO NOTHING`, [id, o.kind, o.code, o.version, o.courseCode]);
    }
  }
}
