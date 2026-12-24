import { rm } from 'node:fs/promises';
import path from 'node:path';
import type pg from 'pg';
import type { Db } from './db.js';

// Files whose rows are gone. `add` runs in the same transaction as the row change; `empty` runs after the commit, and again when the API starts.
export class FileTrash {
  constructor(private db: Db, private privateDir: string) {}

  static async add(c: pg.PoolClient, keys: string[]) {
    await c.query('INSERT INTO files_to_delete (storage_key) SELECT unnest($1::text[]) ON CONFLICT DO NOTHING', [keys]);
  }

  async empty() {
    for (const { storage_key: key } of (await this.db.query('SELECT storage_key FROM files_to_delete')).rows) {
      try {
        await rm(path.join(this.privateDir, key), { force: true });
        await this.db.query('DELETE FROM files_to_delete WHERE storage_key = $1', [key]);
      } catch (err) {
        console.error(`could not delete file ${key}, it stays in files_to_delete`, err);
      }
    }
  }
}
