import type { RowError } from '../../partner-error.js';

export type Item = {
  kind: string; code: string; version: string; label: string; parentCode: string | null; validFrom: string | null; validTo: string | null;
  sourceRecordId: string; sourceRecordVersion: number;
};
type Raw = Record<string, unknown>; // untrusted JSON: every field is checked before use
export type Envelope = { interface_id: 'IF01' | 'IF09'; source_system: string; batch_id: string; records: { source_record_id: string; source_record_version: number; data: Raw }[] };

const KINDS = { IF01: ['programme', 'term', 'course', 'PLO', 'CLO'], IF09: ['improvement'] };
const FIELDS = ['schema_version', 'interface_id', 'source_system', 'target_system', 'batch_id', 'exported_at', 'period', 'records', 'attachments'];
const isObject = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const isText = (v: unknown, max: number): v is string => typeof v === 'string' && !!v.trim() && v.length <= max;
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

// C4 Master V1.1 envelope (openapi: Envelope), as far as P5 uses it
export function envelopeErrors(body: unknown): RowError[] {
  if (!isObject(body)) return [{ field: 'body', message: 'ต้องเป็น Envelope แบบ JSON' }];
  const errors: RowError[] = Object.keys(body).filter((k) => !FIELDS.includes(k)).map((field) => ({ field, message: 'ไม่มีฟิลด์นี้ใน Envelope' }));
  const need = (field: string, ok: boolean, message: string) => { if (!ok) errors.push({ field, message }); };
  need('schema_version', body.schema_version === '1.0', 'ต้องเป็น 1.0');
  need('interface_id', body.interface_id === 'IF01' || body.interface_id === 'IF09', 'P5 รับเฉพาะ IF01 และ IF09');
  need('source_system', isText(body.source_system, 50), 'ต้องมีค่า');
  need('target_system', body.target_system === 'P5', 'ต้องเป็น P5');
  need('batch_id', isText(body.batch_id, 200), 'ต้องมีค่า');
  need('exported_at', typeof body.exported_at === 'string' && !Number.isNaN(Date.parse(body.exported_at)), 'ต้องเป็นวันเวลา');
  need('period', isObject(body.period), 'ต้องมีค่า');
  need('attachments', Array.isArray(body.attachments), 'ต้องเป็นรายการ');
  if (!Array.isArray(body.records) || !body.records.length) errors.push({ field: 'records', message: 'ต้องมีอย่างน้อย 1 record' });
  else {
    const bad = body.records.findIndex((r) => !isObject(r) || !isText(r.source_record_id, 200) || !Number.isInteger(r.source_record_version)
      || (r.source_record_version as number) < 1 || (r.source_record_version as number) > 2_147_483_647 || !isObject(r.data));
    if (bad >= 0) errors.push({ row: bad + 1, field: 'records', message: 'ต้องมี source_record_id, source_record_version (จำนวนเต็มตั้งแต่ 1) และ data' });
  }
  if (!errors.length && JSON.stringify(body).includes('\\u0000')) errors.push({ field: 'records', message: 'มีอักขระที่เก็บไม่ได้ (NUL)' }); // jsonb cannot hold it
  return errors;
}

// P5's own record shape, or the shape in the Master's sample packs. The final field list waits for TBD-02.
function itemOf(e: Envelope, r: Envelope['records'][number]): { item: Item; errors: RowError[] } {
  const d = r.data, errors: Omit<RowError, 'row'>[] = [];
  const master = e.interface_id === 'IF01'
    ? d.programme_id !== undefined && { kind: 'programme', code: d.programme_id, version: d.reference_version, label: d.label ?? d.programme_id, parent_code: d.academic_year_id }
    : d.ci_id !== undefined && { kind: 'improvement', code: d.ci_id, label: [d.source_issue_id, d.status].map(text).filter(Boolean).join(' · ') || d.ci_id };
  const f: Raw = master || d;
  const kind = text(f.kind), code = text(f.code), label = text(f.label), parentCode = text(f.parent_code) || null;
  const outcome = kind === 'PLO' || kind === 'CLO';
  const version = text(f.version) || (outcome ? '' : String(r.source_record_version));
  const validFrom = text(f.valid_from) || null, validTo = text(f.valid_to) || null;
  const need = (field: string, ok: unknown, message: string) => { if (!ok) errors.push({ field, message }); };
  need('kind', KINDS[e.interface_id].includes(kind), `${e.interface_id} รับเฉพาะ ${KINDS[e.interface_id].join(', ')}`);
  need('code', code && code.length <= 50, 'ต้องมีค่า ไม่เกิน 50 ตัวอักษร');
  need('version', version && version.length <= 50, 'PLO และ CLO ต้องระบุรุ่น ไม่เกิน 50 ตัวอักษร');
  need('label', label && label.length <= 500, 'ต้องมีค่า ไม่เกิน 500 ตัวอักษร');
  if (kind === 'CLO') need('parent_code', parentCode, 'CLO ต้องระบุรหัสรายวิชา');
  if (kind === 'term') need('parent_code', /^AY\d{4}$/.test(parentCode ?? ''), 'ภาคการศึกษาต้องระบุปีการศึกษา เช่น AY2569');
  need('valid_from', validFrom ? isDate(validFrom) : kind !== 'term', 'ต้องเป็นวันที่ ปปปป-ดด-วว (ค.ศ.)');
  need('valid_to', validTo ? isDate(validTo) && (!validFrom || validTo >= validFrom) : kind !== 'term', 'ต้องเป็นวันที่ ปปปป-ดด-วว (ค.ศ.) และไม่ก่อนวันเริ่ม');
  return { item: { kind, code, version, label, parentCode, validFrom, validTo, sourceRecordId: r.source_record_id.trim(), sourceRecordVersion: r.source_record_version }, errors };
}

const recordKey = (i: Item) => `${i.sourceRecordId}\n${i.sourceRecordVersion}`;
const codeKey = (i: Item) => JSON.stringify([i.kind, i.code, i.version, i.parentCode]);
const content = (i: Item) => JSON.stringify([i.kind, i.code, i.version, i.label, i.parentCode, i.validFrom, i.validTo]);

// Checks every record against the pack itself and what is already in use. `saved` = rows from the same sender or with the same code.
export function checkRecords(e: Envelope, saved: (Item & { sourceSystem: string })[]) {
  const all = e.records.map((r) => itemOf(e, r));
  const courses = new Set([...saved, ...all.map((x) => x.item)].filter((i) => i.kind === 'course').map((i) => i.code));
  const savedRecords = new Map(saved.filter((i) => i.sourceSystem === e.source_system).map((i) => [recordKey(i), i]));
  const savedCodes = new Set(saved.map(codeKey));
  const seenRecords = new Set<string>(), seenCodes = new Set<string>();
  const errors: RowError[] = [], fresh: Item[] = [];
  let accepted = 0;
  all.forEach(({ item, errors: own }, i) => {
    const old = savedRecords.get(recordKey(item));
    const problem = own[0]
      ?? (seenRecords.has(recordKey(item)) ? { field: 'source_record_id', message: 'รหัสและรุ่นของ record ซ้ำในชุดนี้' }
        : old && content(old) !== content(item) ? { field: 'source_record_version', message: 'record รุ่นนี้เคยนำเข้าด้วยข้อมูลอื่น ต้องส่งเป็นรุ่นใหม่' }
          : !old && savedCodes.has(codeKey(item)) ? { field: 'version', message: `มี ${item.code} รุ่น ${item.version} อยู่แล้ว ต้องใช้รุ่นใหม่` }
            : seenCodes.has(codeKey(item)) ? { field: 'code', message: `${item.code} รุ่น ${item.version} ซ้ำในชุดนี้` }
              : item.kind === 'CLO' && !courses.has(item.parentCode!) ? { field: 'parent_code', message: `ไม่พบรายวิชา ${item.parentCode}` } : null);
    seenRecords.add(recordKey(item));
    seenCodes.add(codeKey(item));
    if (problem) errors.push({ row: i + 1, ...problem }, ...own.slice(1).map((x) => ({ row: i + 1, ...x })));
    else {
      accepted++;
      if (!old) fresh.push(item);
    }
  });
  return { accepted, rejected: all.length - accepted, errors, fresh, items: all.map((x) => x.item) };
}
