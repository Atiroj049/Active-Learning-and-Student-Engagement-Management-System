import { ACTIVITY_TYPES } from '../reference/reference.data.js';
import { MOCK_OUTCOMES, type Outcomes } from '../reference/reference.service.js';

export type ActivityDay = { day: string; startsAt: string; endsAt: string; maxHours: number | null };
export type Outcome = { kind: 'PLO' | 'CLO'; code: string; version: string; courseCode: string | null };
export type ActivityInput = {
  name: string; goal: string; activityType: string; location: string;
  needsApproval: boolean; approvalRef: string | null; unitActivityCode: string | null;
  countsHours: boolean; hoursCriteriaSource: string | null; capacity: number | null;
  days: ActivityDay[]; outcomes: Outcome[];
};

const MAX_HOURS_PER_DAY = 9; // ประกาศ มทร.ล้านนา 2567 ข้อ 8
// Technical limits, not from the SRS: they keep one request from storing oversized data or overflowing an integer column
const MAX_LENGTH = { name: 200, goal: 2000, location: 200, approvalRef: 100, unitActivityCode: 100, hoursCriteriaSource: 500 };
const MAX_CAPACITY = 10_000;
const MAX_DAYS = 60;
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const isTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))
  && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);

type Raw = Record<string, unknown>; // untrusted JSON: every field is checked before use

// Checks a request body against FR01.01–FR01.05, FR01.07, FR02.06. Returns the clean value or field → Thai message.
// `reference` = the PLO/CLO in use; `saved` = what this activity already chose, which keeps its version (P5-FR01.03).
export function validateActivity(input: unknown, reference: Outcomes = MOCK_OUTCOMES, saved: Outcome[] = []): { value?: ActivityInput; errors?: Record<string, string> } {
  const body = input as Raw | undefined;
  const errors: Record<string, string> = {};
  const required = (field: string, label: string) => {
    const v = text(body?.[field]);
    if (!v) errors[field] = `กรุณากรอก${label}`;
    return v;
  };

  const name = required('name', 'ชื่อกิจกรรม');
  const goal = required('goal', 'เป้าหมาย');
  const location = required('location', 'สถานที่');
  for (const [field, max] of Object.entries(MAX_LENGTH)) {
    if (text(body?.[field]).length > max) errors[field] = `ไม่เกิน ${max} ตัวอักษร`;
  }
  const activityType = text(body?.activityType);
  if (!ACTIVITY_TYPES.some((t) => t.code === activityType)) errors.activityType = 'กรุณาเลือกประเภทกิจกรรม';

  const needsApproval = body?.needsApproval === true;
  const approvalRef: string | null = text(body?.approvalRef) || null;
  const unitActivityCode: string | null = text(body?.unitActivityCode) || null;
  if (typeof body?.needsApproval !== 'boolean') errors.needsApproval = 'กรุณาเลือกว่าต้องขออนุมัติหรือไม่';
  if (needsApproval) {
    if (!approvalRef) errors.approvalRef = 'กรุณากรอกเลขอ้างอิงการอนุมัติ';
    if (!unitActivityCode) errors.unitActivityCode = 'กรุณากรอกรหัสกิจกรรมของหน่วยงาน';
  }

  const countsHours = body?.countsHours === true;
  if (typeof body?.countsHours !== 'boolean') errors.countsHours = 'กรุณาเลือกว่านับชั่วโมงหรือไม่';
  const hoursCriteriaSource = countsHours ? required('hoursCriteriaSource', 'แหล่งอ้างอิงเกณฑ์ชั่วโมง') : null;

  const capacity = (body?.capacity ?? null) as number | null;
  if (capacity !== null && !(Number.isInteger(capacity) && capacity >= 1 && capacity <= MAX_CAPACITY)) {
    errors.capacity = `จำนวนรับต้องเป็นจำนวนเต็ม1–${MAX_CAPACITY} หรือเว้นว่างเมื่อไม่จำกัด`;
  }

  const rawDays: Raw[] = Array.isArray(body?.days) ? body.days : [];
  if (rawDays.length === 0) errors.days = 'ต้องมีวันกิจกรรมอย่างน้อย 1 วัน';
  if (rawDays.length > MAX_DAYS) errors.days = `มีวันกิจกรรมได้ไม่เกิน ${MAX_DAYS} วัน`;
  const days: ActivityDay[] = rawDays.map((d, i) => {
    const day = text(d?.day), startsAt = text(d?.startsAt), endsAt = text(d?.endsAt);
    const at = `days.${i}`;
    if (!isDate(day)) errors[`${at}.day`] = 'กรุณาระบุวันที่ให้ถูกต้อง';
    else if (rawDays.findIndex((o) => text(o?.day) === day) !== i) errors[`${at}.day`] = 'วันที่ซ้ำกับวันกิจกรรมอื่น';
    const timesOk = isTime(startsAt) && isTime(endsAt) && minutes(endsAt) > minutes(startsAt);
    if (!isTime(startsAt)) errors[`${at}.startsAt`] = 'กรุณาระบุเวลาเริ่ม (รูปแบบ ชช:นน)';
    else if (!timesOk) errors[`${at}.endsAt`] = 'เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่ม (รูปแบบ ชช:นน)';
    let maxHours: number | null = null;
    if (countsHours && timesOk) {
      const limit = Math.min(MAX_HOURS_PER_DAY, Math.floor((minutes(endsAt) - minutes(startsAt)) / 60));
      maxHours = d?.maxHours as number;
      if (limit < 1) errors[`${at}.maxHours`] = `ช่วงเวลา ${startsAt}–${endsAt} สั้นกว่า 1 ชั่วโมง จึงนับชั่วโมงไม่ได้`;
      else if (!(Number.isInteger(maxHours) && maxHours! >= 1 && maxHours! <= limit)) {
        errors[`${at}.maxHours`] = `ต้องเป็นจำนวนเต็ม 1–${limit} (ไม่เกินช่วงเวลา ${startsAt}–${endsAt} และไม่เกิน ${MAX_HOURS_PER_DAY} ชม./วัน)`;
      }
    }
    return { day, startsAt, endsAt, maxHours };
  });

  const rawOutcomes: Raw[] = Array.isArray(body?.outcomes) ? body.outcomes : [];
  if (body?.outcomes !== undefined && !Array.isArray(body.outcomes)) errors.outcomes = 'outcomes ต้องเป็นรายการ PLO/CLO';
  const unknown: string[] = [];
  const outcomes: Outcome[] = rawOutcomes.map((o) => {
    const kind = o?.kind as Outcome['kind'], code = text(o?.code), courseCode = text(o?.courseCode) || null;
    const old = saved.find((s) => s.kind === kind && s.code === code && s.courseCode === (kind === 'CLO' ? courseCode : null));
    const known = !!old || (kind === 'PLO'
      ? reference.plos.some((p) => p.code === code)
      : kind === 'CLO' && !!reference.courses.find((c) => c.code === courseCode)?.clos.some((c) => c.code === code));
    if (!known) unknown.push([courseCode, code || 'รหัสว่าง'].filter(Boolean).join(' '));
    return { kind, code, version: old?.version ?? reference.version, courseCode: kind === 'CLO' ? courseCode : null };
  });
  if (unknown.length) errors.outcomes = `ไม่พบ ${unknown.join(', ')} ในข้อมูลอ้างอิงกลาง รุ่น ${reference.version}`;
  else if (new Set(outcomes.map((o) => `${o.kind} ${o.courseCode} ${o.code}`)).size < outcomes.length) errors.outcomes = 'เลือก PLO/CLO ซ้ำกัน';

  if (Object.keys(errors).length) return { errors };
  return {
    value: {
      name, goal, activityType, location, needsApproval,
      approvalRef: needsApproval ? approvalRef : null, unitActivityCode: needsApproval ? unitActivityCode : null,
      countsHours, hoursCriteriaSource, capacity, days, outcomes,
    },
  };
}
