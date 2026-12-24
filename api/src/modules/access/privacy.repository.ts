import { inTransaction, type Db } from '../../db.js';

export type Notice = { version: string; effectiveDate: string; content: string };

export class PrivacyRepository {
  constructor(private db: Db) {}

  async current(ref: string): Promise<Notice & { acknowledgedAt: Date | null }> {
    return (await this.db.query(`
      SELECT n.version, to_char(n.effective_date, 'YYYY-MM-DD') AS "effectiveDate", n.content, k.acknowledged_at AS "acknowledgedAt"
      FROM privacy_notices n LEFT JOIN privacy_acknowledgements k ON k.notice_version = n.version AND k.account_ref = $1 WHERE n.is_current`, [ref])).rows[0];
  }

  // Asked on every request (DR-07), so it is one small query
  async status(ref: string): Promise<{ privacyNoticeAcknowledged: boolean; canImport: boolean }> {
    return (await this.db.query(`
      SELECT EXISTS (SELECT 1 FROM privacy_acknowledgements k JOIN privacy_notices n ON n.version = k.notice_version WHERE n.is_current AND k.account_ref = $1) AS "privacyNoticeAcknowledged",
             EXISTS (SELECT 1 FROM accounts WHERE ref = $1 AND role = 'organizer' AND can_import) AS "canImport"`, [ref])).rows[0];
  }

  // null when `version` is not the current one. A repeat keeps the first time.
  async acknowledge(ref: string, version: string): Promise<{ userRef: string; noticeVersion: string; acknowledgedAt: Date } | null> {
    return (await this.db.query(`
      INSERT INTO privacy_acknowledgements (account_ref, notice_version) SELECT $1, version FROM privacy_notices WHERE version = $2 AND is_current
      ON CONFLICT (account_ref, notice_version) DO UPDATE SET acknowledged_at = privacy_acknowledgements.acknowledged_at
      RETURNING account_ref AS "userRef", notice_version AS "noticeVersion", acknowledged_at AS "acknowledgedAt"`, [ref, version])).rows[0] ?? null;
  }
}

// Used by scripts/publish-notice.ts: everybody has to acknowledge the new version. A published version is never edited.
export function publishNotice(db: Db, n: Notice): Promise<void> {
  return inTransaction(db, async (c) => {
    await c.query('UPDATE privacy_notices SET is_current = false WHERE is_current');
    await c.query('INSERT INTO privacy_notices (version, content, effective_date, is_current) VALUES ($1, $2, $3, true)', [n.version, n.content, n.effectiveDate]);
  });
}
