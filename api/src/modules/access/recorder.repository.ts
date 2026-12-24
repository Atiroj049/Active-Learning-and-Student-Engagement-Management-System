import type { Db } from '../../db.js';

const GRANT = `g.account_ref AS "accountRef", acc.display_name AS "displayName", g.granted_by AS "grantedBy", g.granted_at AS "grantedAt"`;

export class RecorderRepository {
  constructor(private db: Db) {}

  async list(activityId: number) {
    return (await this.db.query(`SELECT ${GRANT} FROM activity_recorders g JOIN accounts acc ON acc.ref = g.account_ref
      WHERE g.activity_id = $1 AND g.revoked_at IS NULL ORDER BY g.id`, [activityId])).rows;
  }

  async isActive(activityId: number, ref: string) {
    return !!(await this.db.query('SELECT 1 FROM activity_recorders WHERE activity_id = $1 AND account_ref = $2 AND revoked_at IS NULL', [activityId, ref])).rowCount;
  }

  // null = no such account. The no-op update makes a repeated grant return the row that is already there.
  async grant(activityId: number, ref: string, by: string) {
    return (await this.db.query(`
      WITH g AS (
        INSERT INTO activity_recorders (activity_id, account_ref, granted_by) SELECT $1, ref, $3 FROM accounts WHERE ref = $2
        ON CONFLICT (activity_id, account_ref) WHERE revoked_at IS NULL DO UPDATE SET granted_by = activity_recorders.granted_by RETURNING *)
      SELECT ${GRANT} FROM g JOIN accounts acc ON acc.ref = g.account_ref`, [activityId, ref, by])).rows[0] ?? null;
  }

  async revoke(activityId: number, ref: string, by: string) {
    return !!(await this.db.query(`UPDATE activity_recorders SET revoked_by = $3, revoked_at = now()
      WHERE activity_id = $1 AND account_ref = $2 AND revoked_at IS NULL`, [activityId, ref, by])).rowCount;
  }
}
