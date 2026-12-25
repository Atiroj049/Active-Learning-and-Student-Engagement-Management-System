import type pg from 'pg';
import { inTransaction, type Db } from '../../db.js';

export type Setup = { questions: string[]; opensAt: Date; closesAt: Date };
export type Form = Setup & { questionSetVersion: number };
export type SavedAnswer = { studentRef: string; questionSetVersion: number; answers: string[]; updatedAt: Date };

const ANSWER = `student_ref AS "studentRef", question_set_version AS "questionSetVersion", ARRAY[answer_1, answer_2, answer_3] AS answers, updated_at AS "updatedAt"`;

export class ReflectionRepository {
  constructor(private db: Db) {}

  async form(activityId: number, c: Db | pg.PoolClient = this.db): Promise<Form | null> {
    return (await c.query(`
      SELECT q.version AS "questionSetVersion", ARRAY[q.question_1, q.question_2, q.question_3] AS questions, w.opens_at AS "opensAt", w.closes_at AS "closesAt"
      FROM reflection_windows w JOIN reflection_question_sets q ON q.activity_id = w.activity_id
      WHERE w.activity_id = $1 ORDER BY q.version DESC LIMIT 1`, [activityId])).rows[0] ?? null;
  }

  // Both writers lock the activity row, so no answer can arrive while the questions change (SD-03)
  async saveSetup(activityId: number, s: Setup, by: string): Promise<'saved' | 'has_answers' | 'before_end'> {
    return inTransaction(this.db, async (c) => {
      await lock(c, activityId);
      const { early } = (await c.query(`SELECT max(day + ends_at) AT TIME ZONE 'Asia/Bangkok' > $2 AS early FROM activity_days WHERE activity_id = $1`, [activityId, s.opensAt])).rows[0];
      if (early) return 'before_end';
      const old = await this.form(activityId, c);
      if (!old || old.questions.some((q, i) => q !== s.questions[i])) {
        if ((await c.query('SELECT 1 FROM reflection_answers WHERE activity_id = $1 LIMIT 1', [activityId])).rowCount) return 'has_answers';
        await c.query('INSERT INTO reflection_question_sets (activity_id, version, question_1, question_2, question_3, created_by) VALUES ($1, $2, $3, $4, $5, $6)',
          [activityId, (old?.questionSetVersion ?? 0) + 1, ...s.questions, by]);
      }
      await c.query(`INSERT INTO reflection_windows (activity_id, opens_at, closes_at) VALUES ($1, $2, $3)
        ON CONFLICT (activity_id) DO UPDATE SET opens_at = $2, closes_at = $3`, [activityId, s.opensAt, s.closesAt]);
      return 'saved';
    });
  }

  // `mustBeOpen` throws when the form, read under the lock, does not take answers now
  async saveAnswer(activityId: number, studentRef: string, answers: string[], mustBeOpen: (form: Form | null) => Form): Promise<SavedAnswer> {
    return inTransaction(this.db, async (c) => {
      await lock(c, activityId);
      const { questionSetVersion } = mustBeOpen(await this.form(activityId, c));
      return (await c.query(`
        INSERT INTO reflection_answers (activity_id, student_ref, question_set_version, answer_1, answer_2, answer_3) VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (activity_id, student_ref) DO UPDATE SET question_set_version = $3, answer_1 = $4, answer_2 = $5, answer_3 = $6, updated_at = now()
        RETURNING ${ANSWER}`, [activityId, studentRef, questionSetVersion, ...answers])).rows[0];
    });
  }

  async answers(activityId: number): Promise<SavedAnswer[]> {
    return (await this.db.query(`SELECT ${ANSWER} FROM reflection_answers WHERE activity_id = $1`, [activityId])).rows;
  }
}

const lock = (c: pg.PoolClient, activityId: number) => c.query('SELECT 1 FROM activities WHERE id = $1 FOR UPDATE', [activityId]);
