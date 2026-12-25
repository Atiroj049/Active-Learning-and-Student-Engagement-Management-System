import { createHash } from 'node:crypto';
import { readSheet } from 'read-excel-file/node';
import { PartnerError } from '../../partner-error.js';

// mapping profile p5-reference-v1: one column per field, one row per record
export const MAPPING_PROFILE = 'p5-reference-v1';
const DATA = ['kind', 'code', 'version', 'label', 'parent_code', 'valid_from', 'valid_to'];
const COLUMNS = ['source_record_id', 'source_record_version', ...DATA];

const unreadable = (message: string) => new PartnerError(422, message, 'PACK_INVALID', [{ field: 'file', message }]);

// Turns an uploaded CSV/XLSX into the same envelope a partner sends (P5-N06.01). The batch_id comes from the bytes, so the same file is the same batch.
export async function envelopeFromFile(file: { originalname: string; buffer: Buffer }, interfaceId: string) {
  const [head = [], ...rows] = await cells(file);
  const missing = COLUMNS.filter((c) => !head.includes(c));
  if (missing.length) throw unreadable(`ไฟล์ไม่มีคอลัมน์ ${missing.join(', ')}`);
  const records = rows.filter((r) => r.some(Boolean)).map((r) => {
    const get = (c: string) => r[head.indexOf(c)] || null;
    const version = get('source_record_version');
    return { source_record_id: get('source_record_id'), source_record_version: version && /^\d+$/.test(version) ? Number(version) : version, data: Object.fromEntries(DATA.map((c) => [c, get(c)])) };
  });
  return {
    schema_version: '1.0', interface_id: interfaceId, source_system: 'P1P2', target_system: 'P5',
    batch_id: `FILE-${createHash('sha256').update(file.buffer).digest('hex').slice(0, 16)}`, exported_at: new Date().toISOString(),
    period: { academic_year_id: null }, records, attachments: [],
  };
}

async function cells({ originalname, buffer }: { originalname: string; buffer: Buffer }): Promise<string[][]> {
  if (/\.csv$/i.test(originalname)) {
    const rows = parseCsv(buffer.toString('utf8').replace(/^\uFEFF/, ''));
    if (!rows) throw unreadable('อ่านไฟล์ .csv ไม่ได้ ตรวจเครื่องหมายคำพูดในไฟล์');
    return rows;
  }
  if (!/\.xlsx$/i.test(originalname)) throw unreadable('รองรับเฉพาะไฟล์ .csv, .xlsx หรือ .json');
  // shortcut: a tiny XLSX can unpack to a huge sheet; only accounts with the import right reach this
  const sheet = await readSheet(buffer).catch(() => { throw unreadable('อ่านไฟล์ .xlsx ไม่ได้'); });
  return sheet.map((row) => row.map((v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v === null ? '' : String(v).trim())));
}

// RFC 4180: quoted fields may hold commas, line breaks and doubled quotes. null = not valid CSV
export function parseCsv(text: string): string[][] | null {
  const rows: string[][] = [[]];
  for (const [, quoted, plain, end] of text.matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/gy)) {
    rows.at(-1)!.push((quoted?.replaceAll('""', '"') ?? plain).trim());
    if (end === '') return rows;
    if (end !== ',') rows.push([]);
  }
  return null;
}
