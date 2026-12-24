import { inTransaction, type Db } from '../../db.js';

export type RegisterResult = 'ok' | 'no_activity' | 'student_not_found' | 'duplicate' | 'closed' | 'full';

export class RegistrationRepository {
  constructor(private db: Db) {}

  async list(activityId: number) {
    return (await this.db.query(`SELECT r.student_ref AS "studentRef", acc.display_name AS "displayName", r.registered_at AS "registeredAt"
      FROM registrations r JOIN accounts acc ON acc.ref = r.student_ref WHERE r.activity_id = $1 ORDER BY r.student_ref`, [activityId])).rows;
  }

  // P5-FR02.08. False when there is no such activity.
  async pin(activityId: number, studentRef: string, pinned: boolean) {
    if (!(await this.db.query('SELECT 1 FROM activities WHERE id = $1', [activityId])).rowCount) return false;
    await this.db.query(pinned ? 'INSERT INTO activity_pins (activity_id, student_ref) VALUES ($1, $2) ON CONFLICT DO NOTHING'
      : 'DELETE FROM activity_pins WHERE activity_id = $1 AND student_ref = $2', [activityId, studentRef]);
    return true;
  }

  // ADR-02: lock the activity row so the open/capacity check and the insert happen as one step; the PK stops duplicates.
  register(activityId: number, studentRef: string): Promise<RegisterResult> {
    return inTransaction(this.db, async (c) => {
      const activity = (await c.query('SELECT registration_open, capacity FROM activities WHERE id = $1 FOR UPDATE', [activityId])).rows[0];
      if (!activity) return 'no_activity';
      if (!(await c.query(`SELECT 1 FROM accounts WHERE ref = $1 AND role = 'student'`, [studentRef])).rowCount) return 'student_not_found';
      if ((await c.query('SELECT 1 FROM registrations WHERE activity_id = $1 AND student_ref = $2', [activityId, studentRef])).rowCount) return 'duplicate';
      if (!activity.registration_open) return 'closed';
      const { count } = (await c.query('SELECT count(*)::int AS count FROM registrations WHERE activity_id = $1', [activityId])).rows[0];
      if (activity.capacity !== null && count >= activity.capacity) return 'full';
      await c.query('INSERT INTO registrations (activity_id, student_ref) VALUES ($1, $2)', [activityId, studentRef]);
      return 'ok';
    });
  }
}
