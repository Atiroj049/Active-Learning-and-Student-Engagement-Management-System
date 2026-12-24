import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { FileTrash } from '../src/file-trash.js';
import { activityBody, ORIGIN, testClient, testFiles } from './helpers.js';

const S1 = '6512345678';
const PDF = Buffer.from('%PDF-1.7\nsign-in sheet\n%%EOF');
const OLD = '2020-01-10';
const privateDir = path.join(testFiles.filesDir, 'private');
let t: Awaited<ReturnType<typeof testClient>>;
let id: number;

const day = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' });
const purge = (by = 'T001', activityId: number | string = id) => t.call(by, 'delete', `/activities/${activityId}/personal-data`);
const setUp = async (lastDay: string) => {
  id = (await t.call('T001', 'post', '/activities', activityBody({ days: [{ day: lastDay, startsAt: '09:00', endsAt: '16:00', maxHours: 6 }] }))).body.id;
  await t.call('T001', 'patch', `/activities/${id}/registration`, { open: true });
  await t.call(S1, 'post', `/activities/${id}/registrations`);
  await t.call('T001', 'put', `/activities/${id}/attendance/${lastDay}/${S1}`, { attended: true, evidence: 'ใบลงชื่อ', hours: 6 });
};
const count = async (table: string) => (await t.db.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;

beforeAll(async () => { t = await testClient({ retentionDays: 1461 }); });
beforeEach(async () => { await t.db.query('TRUNCATE activities, audit_log CASCADE'); });
afterAll(() => t.db.end());

describe('deleting personal data after the retention period (DR-04)', () => {
  it('refuses until 1,461 days have passed since the last day', async () => {
    await setUp(day(1460));
    const early = await purge();
    expect(early.status).toBe(409);
    expect(early.body.code).toBe('RETENTION_NOT_DUE');
    expect(await count('registrations')).toBe(1);
    await setUp(day(1461));
    expect((await purge()).status).toBe(200);
  });

  it('deletes everything about the students and the files, and keeps the certified report', async () => {
    await setUp(OLD);
    await t.call('T001', 'put', `/activities/${id}/attendance/${OLD}/${S1}`, { attended: true, evidence: 'ใบลงชื่อ', hours: 5, reason: 'ออกก่อน' });
    await t.call('T001', 'put', `/activities/${id}/reflection`, { questions: ['1', '2', '3'], opensAt: '2020-01-10T16:00:00+07:00', closesAt: '2099-01-01T00:00:00+07:00' });
    await t.call(S1, 'put', `/activities/${id}/reflection/answer`, { answers: ['ก', 'ข', 'ค'] });
    await t.call(S1, 'put', `/activities/${id}/pin`);
    await t.call('T001', 'put', `/activities/${id}/recorders/R001`);
    const f = (await request(t.app).post(`/api/v1/activities/${id}/evidence`).set('Origin', ORIGIN).set('Cookie', t.cookies.T001).attach('file', PDF, 'ใบลงชื่อ.pdf')).body;
    const report = (await t.call('T001', 'post', `/activities/${id}/reports`, { evidenceFileIds: [f.id], noPersonalData: true })).body;
    await t.call('T001', 'post', `/reports/${report.id}/certify`);

    const res = await purge();
    expect(res.body).toEqual({ activityId: id, deletedBy: 'T001', deletedAt: expect.any(String), counts: { registrations: 1, attendance: 1, reflectionAnswers: 1, evidenceFiles: 1 } });
    for (const table of ['registrations', 'attendance', 'attendance_history', 'reflection_answers', 'evidence_files', 'report_evidence', 'activity_pins', 'activity_recorders', 'files_to_delete']) expect(await count(table), table).toBe(0);
    expect(readdirSync(privateDir)).toEqual([]);
    expect((await t.db.query('SELECT actor_ref, action, target FROM audit_log')).rows).toEqual([{ actor_ref: 'T001', action: 'purge_personal_data', target: `activity:${id}` }]);

    const kept = await t.call('T001', 'get', `/reports/${report.id}`);
    expect(kept.body).toMatchObject({ status: 'certified', checksum: report.checksum, snapshot: { totals: { registeredCount: 1, attendedCount: 1 } } });
    expect((await t.call('T001', 'get', `/reports/${report.id}/pdf`)).status).toBe(200);
  });

  it('makes no new report or name list from data that is gone', async () => {
    await setUp(OLD);
    const report = (await t.call('T001', 'post', `/activities/${id}/reports`)).body;
    await purge();
    for (const res of [await t.call('T001', 'post', `/activities/${id}/reports`), await t.call('T001', 'get', `/reports/${report.id}/xlsx`), await t.call('T001', 'patch', `/activities/${id}/registration`, { open: true })]) {
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('PERSONAL_DATA_DELETED');
    }
    expect((await t.call('T001', 'get', `/activities/${id}`)).body).toMatchObject({ registrationOpen: false, personalDataDeletedAt: expect.any(String) });
  });

  it('is for the organizer of the activity only', async () => {
    await setUp(OLD);
    await t.call('T001', 'put', `/activities/${id}/recorders/R001`);
    for (const ref of ['T002', 'R001', S1]) expect((await purge(ref)).status).toBe(403);
    expect((await purge('T001', 999999)).status).toBe(404);
    expect(await count('registrations')).toBe(1);
  });

  it('is off when no retention period is set', async () => {
    const off = await testClient();
    id = (await off.call('T001', 'post', '/activities', activityBody({ days: [{ day: OLD, startsAt: '09:00', endsAt: '16:00', maxHours: 6 }] }))).body.id;
    const res = await off.call('T001', 'delete', `/activities/${id}/personal-data`);
    expect(res.body.code).toBe('RETENTION_NOT_DUE');
  });

  it('tries a file again later when it could not be deleted', async () => {
    const trash = new FileTrash(t.db, path.join(testFiles.filesDir, 'private'));
    const file = path.join(privateDir, 'left-over');
    await t.db.query(`INSERT INTO files_to_delete (storage_key) VALUES ('left-over'), ('already-gone')`);
    (await import('node:fs')).writeFileSync(file, 'x');
    await trash.empty();
    expect(existsSync(file)).toBe(false);
    expect(await count('files_to_delete')).toBe(0);
  });
});
