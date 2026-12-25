import { HttpError } from '../../http-error.js';
import { bangkokDay, isDate } from '../../thai-time.js';
import { ACTIVITY_TYPES, COURSES, OUTCOME_VERSION, PLOS, TERMS } from './reference.data.js';
import type { Item, ReferenceRepository } from './reference.repository.js';

type CodeLabel = { code: string; label: string };
export type Term = { academicYear: string; term: string; startsOn: string; endsOn: string };
export type Outcomes = { version: string; plos: CodeLabel[]; courses: (CodeLabel & { clos: CodeLabel[] })[] };
export type Reference = Outcomes & { activityTypes: CodeLabel[]; terms: Term[] };
export type Range = { from: string; to: string };

export const MOCK_OUTCOMES: Outcomes = { version: OUTCOME_VERSION, plos: PLOS, courses: COURSES };

// Reads what IF01 brought in. Until a pack with PLO/CLO (or terms) is committed, that part comes from the sample data (TBD-02).
export class ReferenceService {
  constructor(private repo: ReferenceRepository) {}

  async get(): Promise<Reference> {
    const items = await this.repo.items();
    return { ...(outcomesOf(items) ?? MOCK_OUTCOMES), activityTypes: ACTIVITY_TYPES, terms: termsOf(items) ?? TERMS };
  }

  // P5-FR05.03: the term of today, or the last one that has started
  async currentTerm(): Promise<Term> {
    const { terms } = await this.get();
    const today = bangkokDay(new Date());
    return terms.filter((t) => t.startsOn <= today).at(-1) ?? terms[0];
  }

  async range(query: Record<string, unknown>): Promise<Range> {
    const term = await this.currentTerm();
    const errors: Record<string, string> = {};
    const day = (field: 'from' | 'to', fallback: string) => {
      const v = query[field];
      if (v === undefined || v === '') return fallback;
      if (typeof v !== 'string' || !isDate(v)) errors[field] = 'กรุณาระบุวันที่ให้ถูกต้อง';
      return v as string;
    };
    const range = { from: day('from', term.startsOn), to: day('to', term.endsOn) };
    if (!Object.keys(errors).length && range.from > range.to) errors.to = 'วันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น';
    if (Object.keys(errors).length) throw new HttpError(400, 'ช่วงวันที่ไม่ถูกต้อง', errors);
    return range;
  }

  // The academic year and term of an activity. Outside every known term, the year is counted from June and the term stays empty.
  async periodOf(day: string): Promise<{ academic_year_id: string; term_id: string | null }> {
    const t = (await this.get()).terms.find((x) => x.startsOn <= day && day <= x.endsOn);
    if (t) return { academic_year_id: t.academicYear, term_id: t.term };
    const [year, month] = day.split('-').map(Number);
    return { academic_year_id: `AY${year + 543 - (month < 6 ? 1 : 0)}`, term_id: null };
  }
}

// PLO and CLO of the newest version only; an activity keeps the older version it already chose
function outcomesOf(items: Item[]): Outcomes | null {
  const version = items.find((i) => i.kind === 'PLO' || i.kind === 'CLO')?.version;
  if (!version) return null;
  const of = (kind: string, keep: (i: Item) => boolean) => items.filter((i) => i.kind === kind && keep(i)).map((i) => ({ code: i.code, label: i.label, parentCode: i.parentCode }))
    .sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }));
  const strip = ({ code, label }: CodeLabel) => ({ code, label });
  const clos = of('CLO', (i) => i.version === version);
  const courses = [...new Set(clos.map((c) => c.parentCode!))].sort();
  return {
    version, plos: of('PLO', (i) => i.version === version).map(strip),
    courses: courses.map((code) => ({
      code, label: items.find((i) => i.kind === 'course' && i.code === code)?.label ?? code, clos: clos.filter((c) => c.parentCode === code).map(strip),
    })),
  };
}

function termsOf(items: Item[]): Term[] | null {
  const terms = new Map<string, Term>();
  for (const i of items) { // newest first, so a corrected term wins
    const key = `${i.parentCode}/${i.code}`;
    if (i.kind === 'term' && !terms.has(key)) terms.set(key, { academicYear: i.parentCode!, term: i.code, startsOn: i.validFrom!, endsOn: i.validTo! });
  }
  return terms.size ? [...terms.values()].sort((a, b) => a.startsOn.localeCompare(b.startsOn)) : null;
}
