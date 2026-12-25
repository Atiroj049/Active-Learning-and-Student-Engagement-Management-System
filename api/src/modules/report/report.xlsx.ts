import writeExcelFile, { type SheetData } from 'write-excel-file/node';
import { thaiDate, thaiDateTime } from '../../thai-time.js';
import { NO_DATA } from './report.pdf.js';
import type { ReportService } from './report.service.js';

type Roster = Awaited<ReturnType<ReportService['roster']>>;
type Value = string | number;

const PENDING = 'รอตรวจสอบ';

function statusOf(days: Roster['rows'][number]['days']) {
  const recorded = days.filter((d) => d !== null);
  if (!recorded.length) return PENDING;
  if (recorded.length < days.length) return recorded.some((d) => d.attended) ? 'เข้าร่วม (รอตรวจสอบบางวัน)' : 'รอตรวจสอบบางวัน';
  return recorded.some((d) => d.attended) ? 'เข้าร่วม' : 'ไม่เข้าร่วม';
}

// One row per registered student (P5-CFR03.02)
export function rosterXlsx(r: Roster, now = new Date()): Promise<Buffer> {
  const head = ['รหัสนักศึกษา', 'ชื่อ', 'สถานะการเข้าร่วม', ...r.days.map((d) => thaiDate(d) + (r.countsHours ? ' (ชม.)' : '')), 'ชั่วโมงรวม'];
  const rows = r.rows.map(({ studentRef, displayName, days }): Value[] => {
    const recorded = days.filter((d) => d !== null);
    const total = !r.countsHours ? 'ไม่นับชั่วโมง' : recorded.length ? recorded.reduce((sum, d) => sum + d.hours, 0) : NO_DATA;
    return [studentRef, displayName, statusOf(days), ...days.map((d) => (d === null ? PENDING : r.countsHours ? d.hours : d.attended ? 'เข้าร่วม' : 'ไม่เข้าร่วม')), total];
  });
  const data: SheetData = [
    [{ value: `รายชื่อและชั่วโมงกิจกรรม: ${r.name}`, fontWeight: 'bold' }],
    [{ value: `ส่งออกเมื่อ ${thaiDateTime(now)} จากข้อมูลปัจจุบัน ตัวเลขอาจต่างจาก PDF ของรายงานรุ่นที่ ${r.version}` }],
    [],
    head.map((value) => ({ value, fontWeight: 'bold', backgroundColor: '#EEEEEE', wrap: true })),
    ...rows.map((row) => row.map((value) => ({ value }))),
  ];
  return writeExcelFile(data, {
    sheet: 'รายชื่อและชั่วโมง', stickyRowsCount: 4, orientation: 'landscape',
    columns: [{ width: 16 }, { width: 28 }, { width: 26 }, ...r.days.map(() => ({ width: 18 })), { width: 14 }],
  }).toBuffer();
}
