import type pg from 'pg';
import { inTransaction, type Db } from '../../db.js';
import { HttpError } from '../../http-error.js';
import type { ActivityInput } from './activity.validation.js';

// The organizer, or an account with an active grant (P5-FR03.01, P5-FR03.09)
const canRecord = (ref: string) => `(a.organizer_ref = ${ref} OR EXISTS (SELECT 1 FROM activity_recorders g
  WHERE g.activity_id = a.id AND g.account_ref = ${ref} AND g.revoked_at IS NULL))`;

const SELECT_ACTIVITY = `
  SELECT a.id, a.organizer_ref AS "organizerRef", acc.display_name AS "organizerName", a.name, a.goal,
         a.activity_type AS "activityType", a.location, a.needs_approval AS "needsApproval",
         a.approval_ref AS "approvalRef", a.unit_activity_code AS "unitActivityCode",
         a.counts_hours AS "countsHours", a.hours_criteria_source AS "hoursCriteriaSource",
         a.capacity, a.registration_open AS "registrationOpen",
         (SELECT count(*)::int FROM registrations r WHERE r.activity_id = a.id) AS "registeredCount",
         EXISTS (SELECT 1 FROM registrations r WHERE r.activity_id = a.id AND r.student_ref = $2) AS registered,
         ${canRecord('$2')} AS "canRecord"
  FROM activities a JOIN accounts acc ON acc.ref = a.organizer_ref`;

export class ActivityRepository {
  constructor(private db: Db) {}

  async list(organizerRef?: string, recorderRef?: string) {
    const { rows } = await this.db.query(`
      SELECT a.id, a.name, a.activity_type AS "activityType", a.location, a.counts_hours AS "countsHours",
             a.capacity, a.registration_open AS "registrationOpen", a.organizer_ref AS "organizerRef",
             to_char(min(d.day), 'YYYY-MM-DD') AS "firstDay", to_char(max(d.day), 'YYYY-MM-DD') AS "lastDay",
             count(d.day)::int AS "dayCount", max(d.max_hours) AS "maxHoursPerDay",
             to_char(min(d.starts_at), 'HH24:MI') AS "startsAt", to_char(max(d.ends_at), 'HH24:MI') AS "endsAt",
             (SELECT count(*)::int FROM registrations r WHERE r.activity_id = a.id) AS "registeredCount",
             (SELECT count(*)::int FROM registrations r JOIN activity_days rd ON rd.activity_id = r.activity_id
                LEFT JOIN attendance t ON t.activity_id = r.activity_id AND t.student_ref = r.student_ref AND t.day = rd.day
              WHERE r.activity_id = a.id AND t.day IS NULL) AS "pendingCount"
      FROM activities a LEFT JOIN activity_days d ON d.activity_id = a.id
      WHERE ($1::text IS NULL OR a.organizer_ref = $1) AND ($2::text IS NULL OR ${canRecord('$2')})
      GROUP BY a.id ORDER BY min(d.day) DESC, a.id DESC`, [organizerRef ?? null, recorderRef ?? null]);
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
          unit_activity_code, counts_hours, hours_criteria_source, capacity)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
        [organizerRef, a.name, a.goal, a.activityType, a.location, a.needsApproval, a.approvalRef,
          a.unitActivityCode, a.countsHours, a.hoursCriteriaSource, a.capacity]);
      await this.writeChildren(c, rows[0].id, a);
      return rows[0].id;
    });
  }

  async update(id: number, a: ActivityInput): Promise<void> {
    await inTransaction(this.db, async (c) => {
      await c.query(`
        UPDATE activities SET name = $2, goal = $3, activity_type = $4, location = $5, needs_approval = $6,
          approval_ref = $7, unit_activity_code = $8, counts_hours = $9, hours_criteria_source = $10,
          capacity = $11, updated_at = now()
        WHERE id = $1`,
        [id, a.name, a.goal, a.activityType, a.location, a.needsApproval, a.approvalRef,
          a.unitActivityCode, a.countsHours, a.hoursCriteriaSource, a.capacity]);
      // Counted after the UPDATE above has locked the activity row, so no registration can slip in between (ADR-01)
      const { count } = (await c.query('SELECT count(*)::int AS count FROM registrations WHERE activity_id = $1', [id])).rows[0];
      if (a.capacity !== null && a.capacity < count) {
        throw new HttpError(400, 'บันทึกไม่สำเร็จ: มี 1 ช่องต้องแก้ไข', { capacity: `มีผู้ลงทะเบียนแล้ว ${count} คน จำนวนรับต้องไม่น้อยกว่านี้` });
      }
      // Days are upserted so attendance keeps pointing at them; dropping a day that has attendance fails (23503).
      await c.query('DELETE FROM activity_days WHERE activity_id = $1 AND NOT (day = ANY($2::date[]))', [id, a.days.map((d) => d.day)]);
      await c.query('DELETE FROM activity_outcomes WHERE activity_id = $1', [id]);
      await this.writeChildren(c, id, a);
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

  private async writeChildren(c: pg.PoolClient, id: number, a: ActivityInput) {
    for (const d of a.days) {
      // shortcut: lowering max_hours keeps hours already recorded above it, re-check them when edit-after-record matters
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
