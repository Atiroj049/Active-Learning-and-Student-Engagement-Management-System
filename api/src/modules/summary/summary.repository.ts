import type { Db } from '../../db.js';

export type Outcome = { result: string; improvement: string; reflectionSummary: string | null };

export class SummaryRepository {
  constructor(private db: Db) {}

  async outcome(activityId: number): Promise<Outcome | null> {
    return (await this.db.query('SELECT result, improvement, reflection_summary AS "reflectionSummary" FROM activity_results WHERE activity_id = $1', [activityId])).rows[0] ?? null;
  }

  async saveOutcome(activityId: number, o: Outcome, by: string) {
    await this.db.query(`INSERT INTO activity_results (activity_id, result, improvement, reflection_summary, updated_by) VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (activity_id) DO UPDATE SET result = $2, improvement = $3, reflection_summary = $4, updated_by = $5, updated_at = now()`,
      [activityId, o.result, o.improvement, o.reflectionSummary, by]);
  }
}
