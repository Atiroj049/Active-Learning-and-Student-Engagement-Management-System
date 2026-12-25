import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { strFromU8, unzipSync } from 'fflate';
import { ApiKeys } from '../src/modules/access/api-key.js';
import { startMock } from './mock-p1p2.js';
import { activityBody, ORIGIN, testClient } from './helpers.js';

const S1 = '6512345678';
const PDF = Buffer.from('%PDF-1.7\nsign-in sheet\n%%EOF');
let mock: Awaited<ReturnType<typeof startMock>>;
let t: Awaited<ReturnType<typeof testClient>>; // sends to the mock partner
let offline: Awaited<ReturnType<typeof testClient>>; // P1P2_API_BASE_URL not set
let id: number;
let key: string;

const report = async (body?: object, certify = true) => {
  const { id: reportId } = (await t.call('T001', 'post', `/activities/${id}/reports`, body)).body;
  if (certify) await t.call('T001', 'post', `/reports/${reportId}/certify`);
  return reportId as number;
};
const send = (reportId: number, body?: object, by = t) => by.call('T001', 'post', `/reports/${reportId}/export`, body);
const get = async (reportId: number) => (await t.call('T001', 'get', `/reports/${reportId}`)).body;
const upload = async () => (await request(t.app).post(`/api/v1/activities/${id}/evidence`).set('Origin', ORIGIN).set('Cookie', t.cookies.T001).attach('file', PDF, 'ใบลงชื่อ.pdf')).body;
const pull = (query = '', apiKey: string | undefined = key) => {
  const r = request(t.app).get(`/api/v1/exports/activity_evidence${query}`);
  return apiKey ? r.set('X-API-Key', apiKey) : r;
};

beforeAll(async () => {
  mock = await startMock();
  t = await testClient({ p1p2: { baseUrl: mock.baseUrl, apiKey: 'partner-key', timeoutMs: 300 } });
  offline = await testClient();
  await t.db.query('TRUNCATE api_keys');
  key = await new ApiKeys(t.db).create('P1P2', ['exports:read:activity_evidence']);
});
beforeEach(async () => {
  await t.db.query('TRUNCATE activities CASCADE');
  mock.reset();
  id = (await t.call('T001', 'post', '/activities', activityBody())).body.id;
  await t.call('T001', 'patch', `/activities/${id}/registration`, { open: true });
  await t.call(S1, 'post', `/activities/${id}/registrations`);
});
afterAll(async () => { await mock.close(); await t.db.end(); });

describe('sending the evidence pack to P1P2 (P5-FR06.03, P5-FR06.05, SI-03)', () => {
  it('refuses a draft', async () => {
    const res = await send(await report(undefined, false));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('REPORT_NOT_CERTIFIED');
    expect(mock.state.batches.size).toBe(0);
  });

  it('uploads the files, sends one envelope and marks the report exported', async () => {
    await t.call('T001', 'put', `/activities/${id}/attendance/2026-12-05/${S1}`, { attended: true, evidence: 'ใบลงชื่อ', hours: 6 });
    await t.call('T001', 'put', `/activities/${id}/outcome`, { result: 'ทำได้', improvement: '', reflectionSummary: 'อยากฝึกเพิ่ม' });
    const f = await upload();
    const reportId = await report({ evidenceFileIds: [f.id], noPersonalData: true });
    const res = await send(reportId);
    expect(res.status).toBe(201);
    const recordId = `P5-ACT-${String(id).padStart(6, '0')}`, fileId = `EV-${String(f.id).padStart(6, '0')}`;
    expect(res.body).toMatchObject({ reportId, sourceRecordId: recordId, sourceRecordVersion: 1, partnerReceipt: { status: 'preview', rejected_count: 0 } });
    expect(await get(reportId)).toMatchObject({ status: 'exported', exportedAt: expect.any(String), pack: { batchId: res.body.batchId, channel: 'push', status: 'sent', lastError: null } });

    const { envelope } = mock.state.batches.get(res.body.batchId)!;
    expect(envelope).toMatchObject({
      schema_version: '1.0', interface_id: 'IF05', source_system: 'P5', target_system: 'P1P2', period: { academic_year_id: 'AY2569', term_id: '2' },
      attachments: [{ source_file_id: fileId, sha256: f.sha256, media_type: 'application/pdf', size_bytes: PDF.length }],
      records: [{ source_record_id: recordId, source_record_version: 1, data: {
        activity_id: recordId, activity_type: 'camp', activity_dates: ['2026-12-05', '2026-12-06'], counts_hours: true, objectives: 'สร้างเว็บแอปได้',
        outcome_refs: [{ kind: 'PLO', code: 'PLO2', version: '2569.2', course_code: null }], target_count: 40, registered: 1, attended: 1,
        reflection_received: null, outcome_result: 'ทำได้', reflection_summary: 'อยากฝึกเพิ่ม', file_refs: [fileId], missing_reason: { reflection_received: expect.any(String) },
      } }],
    });
    expect([...mock.state.files.values()]).toEqual([{ name: `${fileId}.pdf`, sha256: f.sha256 }]);
    expect(JSON.stringify(envelope)).not.toMatch(/6512345678|สมชาย/);
  });

  it('sends null with a reason, never 0, for what is unknown', async () => {
    await t.call('T001', 'put', `/activities/${id}`, activityBody({ capacity: null }));
    const res = await send(await report());
    const { data } = mock.state.batches.get(res.body.batchId)!.envelope.records[0];
    expect(data).toMatchObject({ target_count: null, attended: null, reflection_received: null, outcome_result: null, reflection_summary: null });
    expect(Object.keys(data.missing_reason).sort()).toEqual(['attended', 'outcome_result', 'reflection_received', 'reflection_summary', 'target_count']);
  });

  it.each(['down', 'timeout', 'reject', 'conflict', 'unauthorized', 'not-json'] as const)('stays certified when the partner answers "%s", then succeeds with the same batch', async (mode) => {
    const reportId = await report();
    mock.set(mode);
    const failed = await send(reportId);
    expect(failed.status).toBe(500);
    expect(failed.body.code).toBe('EXPORT_FAILED');
    expect(JSON.stringify(failed.body)).not.toContain('partner-key');
    const { status, pack } = await get(reportId);
    expect(status).toBe('certified');
    expect(pack).toMatchObject({ status: 'failed', lastError: expect.any(String) });
    mock.set('ok');
    const retried = await send(reportId);
    expect(retried.status).toBe(201);
    expect(retried.body.batchId).toBe(pack.batchId);
  });

  it('counts a batch the partner already has as sent, when the first answer was lost', async () => {
    const reportId = await report();
    mock.set('lost-answer');
    expect((await send(reportId)).status).toBe(500);
    expect(mock.state.batches.size).toBe(1);
    mock.set('ok');
    expect((await send(reportId)).status).toBe(201); // the mock answers 200: same batch, same payload
    expect(mock.state.batches.size).toBe(1);
  });

  it('gives the first result back when asked again, also at the same time', async () => {
    const reportId = await report();
    const all = await Promise.all([send(reportId), send(reportId)]);
    expect(all.map((r) => r.status)).toEqual([201, 201]);
    expect(all[0].body.batchId).toBe(all[1].body.batchId);
    expect((await send(reportId)).body).toEqual(all[0].body);
    expect(mock.state.batches.size).toBe(1);
  });

  it('makes a file pack instead when asked, or when no partner address is set', async () => {
    const first = await report();
    mock.set('down');
    await send(first);
    expect((await send(first, { delivery: 'file' })).status).toBe(201);
    expect(await get(first)).toMatchObject({ status: 'exported', pack: { channel: 'file', status: 'sent' } });
    const second = await report();
    expect((await send(second, undefined, offline)).status).toBe(201);
    expect(await get(second)).toMatchObject({ status: 'exported', pack: { channel: 'file' } });
    expect(mock.state.batches.size).toBe(0);
  });

  it('refuses an unknown delivery', async () => {
    expect((await send(await report(), { delivery: 'fax' })).status).toBe(400);
  });
});

describe('the pack as JSON or ZIP (DEP-04)', () => {
  it('gives the owner and the partner the envelope, or a ZIP with the files', async () => {
    const f = await upload();
    const { batchId } = (await send(await report({ evidenceFileIds: [f.id], noPersonalData: true }), { delivery: 'file' })).body;
    const url = `/api/v1/exports/activity_evidence/${batchId}`;
    const owner = await request(t.app).get(url).set('Cookie', t.cookies.T001);
    expect(owner.body.batch_id).toBe(batchId);
    expect((await request(t.app).get(url).set('X-API-Key', key)).body).toEqual(owner.body);
    const zip = await request(t.app).get(url).set('Cookie', t.cookies.T001).set('Accept', 'application/zip').buffer(true).parse((res, cb) => {
      const parts: Buffer[] = [];
      res.on('data', (d: Buffer) => parts.push(d)).on('end', () => cb(null, Buffer.concat(parts)));
    });
    expect(zip.headers['content-type']).toBe('application/zip');
    const files = unzipSync(zip.body);
    expect(JSON.parse(strFromU8(files['envelope.json']))).toEqual(owner.body);
    expect(createHash('sha256').update(files[`files/${owner.body.attachments[0].source_file_id}.pdf`]).digest('hex')).toBe(f.sha256);
  });

  it('is closed to everybody else and answers in the partner error format', async () => {
    const { batchId } = (await send(await report(), { delivery: 'file' })).body;
    const url = `/api/v1/exports/activity_evidence/${batchId}`;
    expect((await request(t.app).get(url)).status).toBe(401);
    for (const ref of ['T002', S1]) expect((await request(t.app).get(url).set('Cookie', t.cookies[ref])).status).toBe(403);
    const missing = await request(t.app).get('/api/v1/exports/activity_evidence/none').set('X-API-Key', key);
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({ code: 'NOT_FOUND', message: expect.any(String), request_id: expect.stringMatching(/^req-/) });
  });
});

describe('IF05 pull (P5-CFR01.05)', () => {
  it('returns only reports that were exported, in one envelope', async () => {
    const f = await upload();
    await report(); // certified only
    const chosen = { evidenceFileIds: [f.id], noPersonalData: true };
    await send(await report(chosen));
    await send(await report(chosen));
    const { body, status } = await pull('?academic_year_id=AY2569&term_id=2');
    expect(status).toBe(200);
    expect(body).toMatchObject({ interface_id: 'IF05', target_system: 'P1P2', period: { academic_year_id: 'AY2569', term_id: '2' } });
    expect(body.records.map((r: { source_record_version: number }) => r.source_record_version)).toEqual([2, 3]);
    expect(body.attachments).toHaveLength(1); // the same file once
    expect((await pull('?academic_year_id=AY2569&term_id=1')).body.records).toEqual([]);
    expect((await pull('?academic_year_id=AY2568')).body.records).toEqual([]);
    expect((await pull('?academic_year_id=AY2569&since=2999-01-01T00:00:00Z')).body.records).toEqual([]);
  });

  it('refuses a missing or wrong key, a key without the scope, a revoked key and bad filters', async () => {
    expect((await pull('', '')).status).toBe(401);
    expect((await pull('', 'wrong')).body.code).toBe('API_KEY_INVALID');
    const other = await new ApiKeys(t.db).create('P2', ['imports:preview:IF01']);
    const noScope = await pull('', other);
    expect(noScope.status).toBe(403);
    expect(noScope.body.code).toBe('API_KEY_SCOPE');
    await t.db.query(`UPDATE api_keys SET revoked_at = now() WHERE partner = 'P2'`);
    expect((await pull('', other)).status).toBe(401);
    const bad = await pull('?academic_year_id=2569&since=yesterday');
    expect(bad.status).toBe(422);
    expect(bad.body.errors.map((e: { field: string }) => e.field)).toEqual(['academic_year_id', 'since']);
    expect((await request(t.app).get('/api/v1/exports/activity_evidence').set('Cookie', t.cookies.T001)).status).toBe(401); // a user session is not a partner
  });
});
