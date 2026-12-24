import { HttpError } from '../../http-error.js';

export type Search = { q?: string; year?: number; month?: number; day?: number };

const PARTS = { year: [2000, 2100, 'ปีต้องเป็น ค.ศ. 2000–2100'], month: [1, 12, 'เดือนต้องเป็น 1–12'], day: [1, 31, 'วันที่ต้องเป็น 1–31'] } as const;

// P5-FR01.08: any mix of name, year, month and day. An empty value means "not searched".
export function parseSearch(query: Record<string, unknown>): Search {
  const search: Search = {}, errors: Record<string, string> = {};
  if (query.q !== undefined && (typeof query.q !== 'string' || query.q.length > 100)) errors.q = 'คำค้นต้องไม่เกิน 100 ตัวอักษร';
  else if (query.q) search.q = (query.q as string).trim();
  for (const [name, [min, max, message]] of Object.entries(PARTS) as [keyof typeof PARTS, (typeof PARTS)[keyof typeof PARTS]][]) {
    const raw = query[name];
    if (raw === undefined || raw === '') continue;
    const n = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : NaN;
    if (n >= min && n <= max) search[name] = n;
    else errors[name] = message;
  }
  if (Object.keys(errors).length) throw new HttpError(400, 'เงื่อนไขค้นหาไม่ถูกต้อง', errors);
  return search;
}
