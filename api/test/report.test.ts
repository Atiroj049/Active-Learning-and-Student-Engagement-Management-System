import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { readSheet } from 'read-excel-file/node';
import { canonicalJson } from '../src/canonical-json.js';
import { reportSections } from '../src/modules/report/report.pdf.js';
import { activityBody, ORIGIN, testClient } from './helpers.js';

const S1 = '6512345678';
const S2 = '6512345679';
const PDF = Buffer.from('%PDF-1.7\nsign-in sheet\n%%EOF');
let t: Awaited<ReturnType<typeof testClient>>;
let id: number;

const attend = (student: string, day: string, hours: number) =>
  t.call('T001', 'put', `/activities/${id}/attendance/${day}/${student}`, { attended: hours > 0, evidence: 'ใบลงชื่อ', hours, reason: 'แก้ตามใบลงชื่อ' });
const makeReport = (body?: object, by = 'T001') => t.call(by, 'post', `/activities/${id}/reports`, body);
const file = async (name = 'ใบลงชื่อ.pdf', activityId = id) =>
  (await request(t.app).post(`/api/v1/activities/${activityId}/evidence`).set('Origin', ORIGIN).set('Cookie', t.cookies.T001).attach('file', PDF, name)).body;
const download = (url: string, by = 'T001') => t.call(by, 'get', url).buffer(true).parse((res, cb) => {
  const parts: Buffer[] = [];
  res.on('data', (d: Buffer) => parts.push(d)).on('end', () => cb(null, Buffer.concat(parts)));
});

beforeAll(async () => { t = await testClient(); });
beforeEach(async () => {
  await t.db.query('TRUNCATE activities CASCADE');
  id = (await t.call('T001', 'post', '/activities', activityBody())).body.id;
  await t.call('T001', 'patch', `/activities/${id}/registration`, { open: true });
  await t.call(S1, 'post', `/activities/${id}/registrations`);
  await t.call(S2, 'post', `/activities/${id}/registrations`);
});
afterAll(() => t.db.end());

describe('making a report version (P5-FR06.04, P5-FR06.06, BRL-10)', () => {
  it('starts as a draft that holds the data of this moment', async () => {
    await attend(S1, '2026-12-05', 6);
    await t.call('T001', 'put', `/activities/${id}/outcome`, { result: 'ทำได้ 1 ระบบ', improvement: 'เพิ่มเวลา', reflectionSummary: 'อยากฝึกเพิ่ม' });
    const res = await makeReport();
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ activityId: id, version: 1, status: 'draft', certifiedBy: null, certifiedAt: null, exportedAt: null });
    expect(res.body.snapshot).toMatchObject({
      period: { academic_year_id: 'AY2569', term_id: '2' },
      activity: { name: 'ค่าย Next.js', organizerName: 'อ.ผู้จัด หนึ่ง', outcomes: [{ kind: 'PLO', code: 'PLO2', version: '2569.2', courseCode: null }] },
      totals: { registeredCount: 2, attendedCount: 1, pendingCount: 3, totalVerifiedHours: 6, reflectionCount: null },
      outcome: { result: 'ทำได้ 1 ระบบ', improvement: 'เพิ่มเวลา', reflectionSummary: 'อยากฝึกเพิ่ม' }, evidence: [],
    });
    expect(res.body.checksum).toBe(createHash('sha256').update(canonicalJson(res.body.snapshot)).digest('hex'));
    expect((await t.call('T001', 'get', `/reports/${res.body.id}`)).body).toEqual(res.body);
  });

  it('keeps an old version unchanged when the data changes, and numbers the new one after it', async () => {
    const first = (await makeReport()).body;
    await t.call('T001', 'post', `/reports/${first.id}/certify`);
    await attend(S1, '2026-12-05', 6);
    const second = (await makeReport()).body;
    expect(second).toMatchObject({ version: 2, status: 'draft', snapshot: { totals: { attendedCount: 1 } } });
    expect((await t.call('T001', 'get', `/reports/${first.id}`)).body).toMatchObject({ status: 'certified', snapshot: first.snapshot, checksum: first.checksum });
    const list = (await t.call('T001', 'get', `/activities/${id}/reports`)).body;
    expect(list.map((r: { version: number }) => r.version)).toEqual([2, 1]);
  });

  it('gives simultaneous requests different version numbers', async () => {
    const made = await Promise.all([1, 2, 3, 4].map(() => makeReport()));
    expect(made.map((r) => r.body.version).sort()).toEqual([1, 2, 3, 4]);
  });

  it('never stores who registered, came or answered (DR-06, ADR-03)', async () => {
    await attend(S1, '2026-12-05', 6);
    const text = JSON.stringify((await makeReport()).body.snapshot);
    for (const secret of [S1, S2, 'สมชาย', 'สมหญิง']) expect(text).not.toContain(secret);
  });

  it('adds chosen files only when the organizer confirms they hold no personal data (P5-FR06.03)', async () => {
    const f = await file();
    const refused = await makeReport({ evidenceFileIds: [f.id] });
    expect(refused.status).toBe(400);
    expect(refused.body.errors).toHaveProperty('noPersonalData');
    const ok = await makeReport({ evidenceFileIds: [f.id], noPersonalData: true });
    expect(ok.body.snapshot.evidence).toEqual([{ id: f.id, name: 'ใบลงชื่อ.pdf', version: 1, mimeType: 'application/pdf', size: PDF.length, sha256: f.sha256 }]);
  });

  it('refuses more than 10 files, repeated files and files of another activity', async () => {
    const other = (await t.call('T001', 'post', '/activities', activityBody())).body.id;
    const [mine, foreign] = [await file(), await file('อื่น.pdf', other)];
    for (const evidenceFileIds of [[foreign.id], [mine.id, mine.id], Array.from({ length: 11 }, (_, i) => i + 1), 'x', [1.5]]) {
      const res = await makeReport({ evidenceFileIds, noPersonalData: true });
      expect(res.status).toBe(400);
      expect(res.body.errors).toHaveProperty('evidenceFileIds');
    }
  });
});

describe('certifying (P5-FR06.02)', () => {
  it('records who and when, once', async () => {
    const { id: reportId } = (await makeReport()).body;
    const res = await t.call('T001', 'post', `/reports/${reportId}/certify`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'certified', certifiedBy: 'T001', certifiedByName: 'อ.ผู้จัด หนึ่ง', certifiedAt: expect.any(String) });
    const again = await t.call('T001', 'post', `/reports/${reportId}/certify`);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('REPORT_NOT_DRAFT');
  });
});

describe('PDF (P5-CFR03.01)', () => {
  const values = (body: { snapshot: object }) => Object.fromEntries(reportSections(body as never).flatMap((s) => s.rows));

  it('downloads a PDF in any status', async () => {
    const { id: reportId } = (await makeReport()).body;
    const res = await download(`/reports/${reportId}/pdf`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.body.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('says ไม่มีข้อมูล for what has not been recorded, never 0', async () => {
    const v = values((await makeReport()).body);
    expect(v).toMatchObject({ 'ผู้ลงทะเบียน': '2 คน', 'ผู้เข้าร่วม': 'ไม่มีข้อมูล', 'ชั่วโมงที่ตรวจสอบแล้ว': 'ไม่มีข้อมูล', 'ผู้ตอบ Reflection': 'ไม่มีข้อมูล', 'ผลตามเป้าหมาย': 'ไม่มีข้อมูล', 'ข้อเสนอปรับปรุง': 'ไม่มีข้อมูล', 'สรุป Reflection': 'ไม่มีข้อมูล' });
  });

  it('prints recorded values, and says when hours are not counted', async () => {
    await attend(S1, '2026-12-05', 6);
    expect(values((await makeReport()).body)).toMatchObject({ 'ผู้เข้าร่วม': '1 คน', 'ชั่วโมงที่ตรวจสอบแล้ว': '6 ชั่วโมง' });
    id = (await t.call('T001', 'post', '/activities', activityBody({ countsHours: false, days: [{ day: '2026-12-05', startsAt: '09:00', endsAt: '16:00' }] }))).body.id;
    expect(values((await makeReport()).body)['ชั่วโมงที่ตรวจสอบแล้ว']).toBe('กิจกรรมนี้ไม่นับชั่วโมง');
  });
});

describe('XLSX (P5-CFR03.02)', () => {
  it('lists every registered student with the hours of each day from current data', async () => {
    const { id: reportId } = (await makeReport()).body;
    await attend(S1, '2026-12-05', 6); // after the report was made
    await attend(S1, '2026-12-06', 3);
    await attend(S2, '2026-12-05', 0);
    const res = await download(`/reports/${reportId}/xlsx`);
    expect(res.headers['content-type']).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    const rows = await readSheet(res.body);
    expect(String(rows.flat().find((c) => String(c).startsWith('ส่งออกเมื่อ')))).toContain('25');
    const head = rows.findIndex((r) => r[0] === 'รหัสนักศึกษา');
    expect(rows[head]).toEqual(['รหัสนักศึกษา', 'ชื่อ', 'สถานะการเข้าร่วม', '5 ธ.ค. 2569 (ชม.)', '6 ธ.ค. 2569 (ชม.)', 'ชั่วโมงรวม']);
    expect(rows.slice(head + 1)).toEqual([
      [S1, 'สมชาย ใจดี', 'เข้าร่วม', 6, 3, 9],
      [S2, 'สมหญิง ขยัน', 'รอตรวจสอบบางวัน', 0, 'รอตรวจสอบ', 0],
    ]);
  });

  it('has no total for a student with nothing recorded', async () => {
    const { id: reportId } = (await makeReport()).body;
    const rows = await readSheet((await download(`/reports/${reportId}/xlsx`)).body);
    expect(rows.at(-1)).toEqual([S2, 'สมหญิง ขยัน', 'รอตรวจสอบ', 'รอตรวจสอบ', 'รอตรวจสอบ', 'ไม่มีข้อมูล']);
  });

  it('shows attendance instead of hours when the activity does not count hours', async () => {
    id = (await t.call('T001', 'post', '/activities', activityBody({ countsHours: false, days: [{ day: '2026-12-05', startsAt: '09:00', endsAt: '16:00' }] }))).body.id;
    await t.call('T001', 'patch', `/activities/${id}/registration`, { open: true });
    await t.call(S1, 'post', `/activities/${id}/registrations`);
    await t.call('T001', 'put', `/activities/${id}/attendance/2026-12-05/${S1}`, { attended: true, evidence: 'ใบลงชื่อ' });
    const rows = await readSheet((await download(`/reports/${(await makeReport()).body.id}/xlsx`)).body);
    expect(rows.at(-1)).toEqual([S1, 'สมชาย ใจดี', 'เข้าร่วม', 'เข้าร่วม', 'ไม่นับชั่วโมง']);
  });
});

describe('access (DR-02, DR-06)', () => {
  it('keeps reports to the organizer of the activity', async () => {
    const { id: reportId } = (await makeReport()).body;
    await t.call('T001', 'put', `/activities/${id}/recorders/R001`);
    for (const ref of ['T002', 'R001', S1]) {
      for (const [method, url] of [['get', `/activities/${id}/reports`], ['post', `/activities/${id}/reports`], ['get', `/reports/${reportId}`],
        ['post', `/reports/${reportId}/certify`], ['get', `/reports/${reportId}/pdf`], ['get', `/reports/${reportId}/xlsx`], ['post', `/reports/${reportId}/export`]] as const) {
        expect((await t.call(ref, method, url)).status, `${ref} ${method} ${url}`).toBe(403);
      }
    }
    expect((await request(t.app).get(`/api/v1/reports/${reportId}`)).status).toBe(401);
  });

  it('answers 404 for an unknown report', async () => {
    for (const bad of ['999999', 'abc', '0']) expect((await t.call('T001', 'get', `/reports/${bad}`)).status).toBe(404);
  });
});
