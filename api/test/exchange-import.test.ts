import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import writeExcelFile from 'write-excel-file/node';
import { ApiKeys } from '../src/modules/access/api-key.js';
import { parseCsv } from '../src/modules/import/import.file.js';
import { activityBody, ORIGIN, testClient } from './helpers.js';

type Rec = { source_record_id: string; source_record_version: number; data: Record<string, unknown> };
const sample = (name: string) => readFileSync(new URL(`../data/samples/${name}`, import.meta.url));
const IF01 = JSON.parse(sample('IF01_test_pack.json').toString());
const IF09 = JSON.parse(sample('IF09_test_pack.json').toString());
let t: Awaited<ReturnType<typeof testClient>>;
let key: string;

const push = (body: object, apiKey = key) => request(t.app).post('/api/v1/import-batches').set('X-API-Key', apiKey).send(body);
const file = (bytes: Buffer, name: string, fields: Record<string, string> = {}, by = 'T001') => {
  const r = request(t.app).post('/api/v1/import-batches').set('Origin', ORIGIN).set('Cookie', t.cookies[by]);
  for (const [k, v] of Object.entries({ interface_id: 'IF01', mapping_profile_id: 'p5-reference-v1', ...fields })) r.field(k, v);
  return r.attach('file', bytes, name);
};
const commit = (batch: { import_batch_id: string; checksum: string }, by = 'T001') => t.call(by, 'post', `/import-batches/${batch.import_batch_id}/commit`, { checksum: batch.checksum });
const reference = async () => (await t.call('T001', 'get', '/reference')).body;
const items = async () => (await t.db.query('SELECT count(*)::int AS n FROM reference_items')).rows[0].n;
const pack = (records: Rec[], over: object = {}) => ({ ...IF01, batch_id: `B-${Math.random()}`, records, ...over });
const rec = (id: string, data: object, version = 1): Rec => ({ source_record_id: id, source_record_version: version, data: { ...data } });
const plo = (code: string, over: object = {}, version = 1) => rec(`R-${code}`, { kind: 'PLO', code, version: '2570.1', label: `ผลลัพธ์ ${code}`, ...over }, version);

beforeAll(async () => {
  t = await testClient();
  await t.db.query('TRUNCATE api_keys');
  key = await new ApiKeys(t.db).create('P1P2', ['imports:preview:IF01', 'imports:preview:IF09']);
  await t.db.query(`UPDATE accounts SET can_import = true WHERE ref = 'T001'`);
});
beforeEach(async () => { await t.db.query('TRUNCATE import_batches, audit_log, activities CASCADE'); });
afterAll(() => t.db.end());

describe('preview (P5-CFR01.01, P5-CFR01.02)', () => {
  it('checks a pack from the partner and changes nothing', async () => {
    const before = await reference();
    const res = await push(IF01);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: 'preview', accepted_count: IF01.records.length, rejected_count: 0, committed_at: null, errors: [], checksum: expect.stringMatching(/^[a-f0-9]{64}$/) });
    expect(res.body.sample[0]).toMatchObject({ kind: 'programme', code: 'TEST-SE' });
    expect(await reference()).toEqual(before);
    expect((await t.call('T001', 'get', `/import-batches/${res.body.import_batch_id}`)).body).toMatchObject({ checksum: res.body.checksum, batch_id: 'TEST-IF01-001', interface_id: 'IF01', source_system: 'P1P2' });
    expect((await request(t.app).get(`/api/v1/import-batches/${res.body.import_batch_id}`).set('X-API-Key', key)).status).toBe(200);
  });

  it('reads the same data from CSV and XLSX', async () => {
    const csv = await file(sample('IF01_test_file.csv'), 'if01.csv');
    expect(csv.status).toBe(201);
    expect(csv.body).toMatchObject({ accepted_count: IF01.records.length, rejected_count: 0 });
    const xlsx = await writeExcelFile([
      ['source_record_id', 'source_record_version', 'kind', 'code', 'version', 'label', 'parent_code', 'valid_from', 'valid_to'].map((value) => ({ value })),
      [{ value: 'X-1' }, { value: 1 }, { value: 'PLO' }, { value: 'PLO9' }, { value: '2570.1' }, { value: 'ทดสอบ' }, null, null, null],
      [{ value: 'X-2' }, { value: 1 }, { value: 'term' }, { value: 1 }, null, { value: 'ภาค 1' }, { value: 'AY2570' }, { value: new Date('2027-06-01T00:00:00Z'), format: 'yyyy-mm-dd' }, { value: '2027-10-31' }],
    ]).toBuffer();
    const res = await file(xlsx, 'if01.xlsx');
    expect(res.body).toMatchObject({ accepted_count: 2, rejected_count: 0, errors: [] });
    expect(res.body.sample[1]).toMatchObject({ kind: 'term', code: '1', valid_from: '2027-06-01', valid_to: '2027-10-31' });
  });

  it('accepts the shapes of the Master fixtures', async () => {
    const master = await push(pack([rec('DEMO-IF01-R001', { programme_id: 'DEMO-SE', reference_version: '1', academic_year_id: 'AY2569' })]));
    expect(master.body).toMatchObject({ rejected_count: 0, sample: [{ kind: 'programme', code: 'DEMO-SE', version: '1', parent_code: 'AY2569' }] });
    const improvement = await push(IF09);
    expect(improvement.body).toMatchObject({ rejected_count: 0, sample: [{ kind: 'improvement', code: 'TEST-CI-001' }] });
    expect((await commit(improvement.body)).body.status).toBe('committed');
  });

  it.each([
    ['no code', plo('PLO1', { code: ' ' }), 'code'],
    ['an unknown kind', plo('PLO1', { kind: 'KPI' }), 'kind'],
    ['a kind of the other interface', rec('R', { kind: 'improvement', code: 'CI', version: '1', label: 'x' }), 'kind'],
    ['a PLO without a version', plo('PLO1', { version: '' }), 'version'],
    ['a term without a start date', rec('R', { kind: 'term', code: '1', label: 'ภาค 1', parent_code: 'AY2570', valid_to: '2027-10-31' }), 'valid_from'],
    ['a term that ends before it starts', rec('R', { kind: 'term', code: '1', label: 'ภาค 1', parent_code: 'AY2570', valid_from: '2027-06-01', valid_to: '2027-05-01' }), 'valid_to'],
    ['a date that does not exist', rec('R', { kind: 'term', code: '1', label: 'ภาค 1', parent_code: 'AY2570', valid_from: '2027-02-30', valid_to: '2027-05-01' }), 'valid_from'],
    ['a CLO whose course is not known', rec('R', { kind: 'CLO', code: 'CLO1', version: '2570.1', label: 'x', parent_code: 'NOPE101' }), 'parent_code'],
  ])('points at the row and field for %s, and blocks the commit (P5-CFR01.03)', async (_name, bad, field) => {
    const res = await push(pack([plo('PLO5'), bad as Rec]));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ accepted_count: 1, rejected_count: 1, errors: [{ row: 2, field }] });
    const refused = await commit(res.body);
    expect(refused.status).toBe(422);
    expect(refused.body).toMatchObject({ code: 'PACK_INVALID', request_id: expect.any(String), errors: [{ row: 2, field }] });
    expect(await items()).toBe(0);
  });

  it('finds duplicates inside a pack and changed data under an old record version', async () => {
    expect((await push(pack([plo('PLO1'), plo('PLO1')]))).body.errors).toMatchObject([{ row: 2, field: 'source_record_id' }]);
    expect((await push(pack([plo('PLO1'), rec('OTHER', plo('PLO1').data)]))).body.errors).toMatchObject([{ row: 2, field: 'code' }]);
    await commit((await push(pack([plo('PLO1')]))).body);
    expect((await push(pack([plo('PLO1', { label: 'แก้ข้อความ' })]))).body.errors).toMatchObject([{ row: 1, field: 'source_record_version' }]);
    expect((await push(pack([plo('PLO1', { label: 'แก้ข้อความ' }, 2)]))).body.errors).toMatchObject([{ row: 1, field: 'version' }]);
    const same = await push(pack([plo('PLO1')])); // already here, nothing to add
    expect(same.body.rejected_count).toBe(0);
    expect((await commit(same.body)).status).toBe(200);
    expect(await items()).toBe(1);
  });

  it.each([
    ['no batch_id', { batch_id: undefined }, 'batch_id'], ['another interface', { interface_id: 'IF05' }, 'interface_id'], ['another target', { target_system: 'P4' }, 'target_system'],
    ['a sender that is not the key owner', { source_system: 'P9' }, 'source_system'], ['no records', { records: [] }, 'records'], ['an unknown field', { extra: 1 }, 'extra'],
    ['another schema version', { schema_version: '2.0' }, 'schema_version'], ['a record without a version', { records: [{ source_record_id: 'x', data: {} }] }, 'records'],
  ])('refuses an envelope with %s', async (_name, over, field) => {
    const res = await push({ ...IF01, ...over });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('PACK_INVALID');
    expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual([field]);
  });

  it('refuses files it cannot read, too many records and packs over 10 MB', async () => {
    expect((await file(Buffer.from('a,b\n1,2'), 'x.csv')).body).toMatchObject({ code: 'PACK_INVALID', errors: expect.any(Array) });
    expect((await file(Buffer.from('not a zip'), 'x.xlsx')).status).toBe(422);
    expect((await file(Buffer.from('x'), 'x.pdf')).status).toBe(422);
    expect((await file(sample('IF01_test_file.csv'), 'x.csv', { mapping_profile_id: 'other' })).status).toBe(422);
    const many = await push(pack(Array.from({ length: 5001 }, (_, i) => plo(`PLO${i}`))));
    expect(many.status).toBe(413);
    expect(many.body.code).toBe('LIMIT_EXCEEDED');
    expect((await push(pack([plo('PLO1', { label: 'x'.repeat(11 * 1024 * 1024) })]))).body.code).toBe('LIMIT_EXCEEDED');
    expect((await file(Buffer.alloc(11 * 1024 * 1024, 'a'), 'x.csv')).body.code).toBe('LIMIT_EXCEEDED');
    const broken = await request(t.app).post('/api/v1/import-batches').set('X-API-Key', key).set('Content-Type', 'application/json').send('{');
    expect(broken.body).toMatchObject({ code: 'PACK_INVALID', request_id: expect.any(String) });
  });

  it('takes 5,000 records in one pack', async () => {
    const res = await push(pack(Array.from({ length: 5000 }, (_, i) => plo(`PLO${i}`))));
    expect(res.body.accepted_count).toBe(5000);
    expect((await commit(res.body)).body.status).toBe('committed');
    expect(await items()).toBe(5000);
  }, 20_000);
});

describe('CSV', () => {
  it('reads quoted fields, and refuses a broken quote instead of guessing', () => {
    expect(parseCsv('a,b\r\n"x, ""y""","1\n2"\n,z')).toEqual([['a', 'b'], ['x, "y"', '1\n2'], ['', 'z']]);
    expect(parseCsv('"abc"x,1')).toBeNull();
  });
});

describe('sending the same batch again (P5-CFR01.04, P5-CFR01.06)', () => {
  it('returns the first receipt for the same content, even with a new export time', async () => {
    const first = await push(IF01);
    const again = await push({ ...IF01, exported_at: '2026-12-25T09:00:00+07:00' });
    expect(again.status).toBe(200);
    expect(again.body.import_batch_id).toBe(first.body.import_batch_id);
    await commit(first.body);
    expect((await push(IF01)).body.status).toBe('committed');
    expect((await t.db.query('SELECT 1 FROM import_batches')).rowCount).toBe(1);
  });

  it('refuses other content under the same batch_id', async () => {
    await push(IF01);
    const res = await push({ ...IF01, records: IF01.records.slice(1) });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('BATCH_CONFLICT');
  });
});

describe('commit (P5-CFR01.02 to P5-CFR01.04)', () => {
  it('puts the reference data to use, once, and records who did it', async () => {
    const { body } = await push(IF01);
    const res = await commit(body);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'committed', committed_at: expect.any(String) });
    const ref = await reference();
    expect(ref.version).toBe('TEST-2569.3');
    expect(ref.plos.map((p: { code: string }) => p.code)).toEqual(['PLO1', 'PLO2', 'PLO3', 'PLO4', 'PLO5']);
    expect(ref.courses).toMatchObject([{ code: 'ENGSE203', label: 'การเขียนโปรแกรมเว็บ', clos: [{ code: 'CLO1' }, { code: 'CLO2' }, { code: 'CLO3' }] }]);
    expect(ref.terms).toEqual([
      { academicYear: 'AY2569', term: '1', startsOn: '2026-06-01', endsOn: '2026-10-31' }, { academicYear: 'AY2569', term: '2', startsOn: '2026-11-01', endsOn: '2027-03-31' }]);
    expect((await commit(body)).body).toEqual(res.body);
    expect((await t.db.query('SELECT actor_ref, action, target FROM audit_log')).rows).toEqual([{ actor_ref: 'T001', action: 'commit_import', target: `import_batch:${body.import_batch_id}` }]);
  });

  it('refuses a wrong checksum and a preview older than 24 hours, until it is sent again', async () => {
    const { body } = await push(IF01);
    expect((await commit({ ...body, checksum: 'x' })).status).toBe(422);
    await t.db.query(`UPDATE import_batches SET received_at = now() - interval '25 hours'`);
    expect((await commit(body)).status).toBe(422);
    await push(IF01);
    expect((await commit(body)).status).toBe(200);
  });

  it('checks the rows again, because another batch may have come in between', async () => {
    const first = (await push(pack([plo('PLO1')]))).body;
    const second = (await push(pack([plo('PLO1', { label: 'อีกแบบ' }), plo('PLO2')]))).body;
    await commit(first);
    const res = await commit(second);
    expect(res.status).toBe(422);
    expect(res.body.errors).toMatchObject([{ row: 1, field: 'source_record_version' }]);
    expect(await items()).toBe(1);
  });

  it('keeps the version an activity already chose (P5-FR01.03)', async () => {
    const old = (await t.call('T001', 'post', '/activities', activityBody())).body.id;
    await commit((await push(IF01)).body);
    const body = activityBody({ name: 'ชื่อใหม่', outcomes: [{ kind: 'PLO', code: 'PLO2', version: '2569.2' }, { kind: 'PLO', code: 'PLO5' }] });
    expect((await t.call('T001', 'put', `/activities/${old}`, body)).status).toBe(200);
    expect((await t.call('T001', 'get', `/activities/${old}`)).body.outcomes).toEqual([
      { kind: 'PLO', code: 'PLO2', version: '2569.2', courseCode: null }, { kind: 'PLO', code: 'PLO5', version: 'TEST-2569.3', courseCode: null }]);
    const fresh = (await t.call('T001', 'post', '/activities', activityBody())).body.id;
    expect((await t.call('T001', 'get', `/activities/${fresh}`)).body.outcomes[0].version).toBe('TEST-2569.3');
  });
});

describe('who may import (P5-CFR01.05, TBD-01)', () => {
  it('needs the import right for a user, and a commit is never open to a key', async () => {
    const { body } = await push(IF01);
    for (const ref of ['T002', 'R001', '6512345678']) {
      expect((await file(sample('IF01_test_file.csv'), 'x.csv', {}, ref)).status, ref).toBe(403);
      expect((await commit(body, ref)).status).toBe(403);
      expect((await t.call(ref, 'get', `/import-batches/${body.import_batch_id}`)).status).toBe(403);
    }
    const byKey = await request(t.app).post(`/api/v1/import-batches/${body.import_batch_id}/commit`).set('X-API-Key', key).send({ checksum: body.checksum });
    expect([401, 403]).toContain(byKey.status);
    expect(await items()).toBe(0);
    expect((await request(t.app).post('/api/v1/import-batches').send(IF01)).status).toBe(401);
  });

  it('keeps a key to its scopes and to its own batches', async () => {
    const other = await new ApiKeys(t.db).create('P2', ['imports:preview:IF09']);
    expect((await push({ ...IF01, source_system: 'P2' }, other)).body.code).toBe('API_KEY_SCOPE');
    const { body } = await push(IF01);
    expect((await request(t.app).get(`/api/v1/import-batches/${body.import_batch_id}`).set('X-API-Key', other)).status).toBe(404);
    expect((await t.call('T001', 'get', '/import-batches/999999')).status).toBe(404);
  });
});
