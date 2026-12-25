import { createRequire } from 'node:module';
import PDFDocument from 'pdfkit';
import { thaiDate, thaiDateTime } from '../../thai-time.js';
import { ACTIVITY_TYPES } from '../reference/reference.data.js';
import type { Report } from './report.repository.js';

export const NO_DATA = 'ไม่มีข้อมูล';
export const STATUS_LABEL = { draft: 'ร่าง', certified: 'ตรวจรับรองแล้ว', exported: 'ส่งออกแล้ว' };

const font = (name: string) => createRequire(import.meta.url).resolve(`@expo-google-fonts/sarabun/${name}.ttf`);
const count = (n: number | null, unit: string) => (n === null ? NO_DATA : `${n.toLocaleString('en-US')} ${unit}`);
const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

export type Section = { title: string; rows: [string, string][] };

// What the PDF says, kept apart from how it is drawn. Anything not recorded reads ไม่มีข้อมูล (P5-FR05.05).
export function reportSections({ snapshot: { activity: a, totals: t, outcome, evidence } }: Pick<Report, 'snapshot'>): Section[] {
  const hours = !a.countsHours ? 'กิจกรรมนี้ไม่นับชั่วโมง' : t.attendedCount === null ? NO_DATA : count(t.totalVerifiedHours, 'ชั่วโมง');
  return [
    { title: 'ข้อมูลกิจกรรม', rows: [
      ['ชื่อกิจกรรม', a.name],
      ['ประเภท', ACTIVITY_TYPES.find((x) => x.code === a.activityType)?.label ?? a.activityType],
      ['เป้าหมาย', a.goal],
      ['วันและเวลา', a.days.map((d) => `${thaiDate(d.day)} เวลา ${d.startsAt}–${d.endsAt} น.`).join('\n')],
      ['สถานที่', a.location],
      ['ผู้จัดกิจกรรม', a.organizerName],
      ['เลขอ้างอิงการอนุมัติ', a.approvalRef ?? 'ไม่ต้องขออนุมัติ'],
      ['รหัสกิจกรรมของหน่วยงาน', a.unitActivityCode ?? NO_DATA],
      ['PLO/CLO ที่เกี่ยวข้อง', a.outcomes.map((o) => `${o.courseCode ? `${o.courseCode} ` : ''}${o.code} (รุ่น ${o.version})`).join(', ') || NO_DATA],
      ['เกณฑ์ชั่วโมง', a.hoursCriteriaSource ?? 'กิจกรรมนี้ไม่นับชั่วโมง'],
    ] },
    { title: 'จำนวนและชั่วโมง', rows: [
      ['จำนวนรับ', a.capacity === null ? 'ไม่จำกัด' : count(a.capacity, 'คน')],
      ['ผู้ลงทะเบียน', count(t.registeredCount, 'คน')],
      ['ผู้เข้าร่วม', count(t.attendedCount, 'คน')],
      ['ชั่วโมงที่ตรวจสอบแล้ว', hours],
      ['รายการรอตรวจสอบ', count(t.pendingCount, 'รายการ')],
      ['ผู้ตอบ Reflection', count(t.reflectionCount, 'คน')],
    ] },
    { title: 'ผลของกิจกรรม', rows: [
      ['ผลตามเป้าหมาย', outcome?.result || NO_DATA],
      ['ข้อเสนอปรับปรุง', outcome?.improvement || NO_DATA],
      ['สรุป Reflection', outcome?.reflectionSummary || NO_DATA],
    ] },
    { title: 'รายการหลักฐาน', rows: evidence.length
      ? evidence.map((f, i) => [`ไฟล์ที่ ${i + 1}`, `${f.name} (รุ่น ${f.version}, ${size(f.size)})`])
      : [['ไฟล์หลักฐาน', NO_DATA]] },
  ];
}

// Thai has no spaces between words, so mark where a line may break
const words = new Intl.Segmenter('th', { granularity: 'word' });
const wrap = (text: string) => [...words.segment(text)].map((s) => s.segment).join('\u200b');

export function reportPdf(report: Report): Promise<Buffer> {
  const { version, status, dataAsOf, certifiedAt, certifiedByName, snapshot } = report;
  const doc = new PDFDocument({ size: 'A4', margins: { top: 56, bottom: 64, left: 56, right: 56 }, bufferPages: true, font: font('400Regular/Sarabun_400Regular'), info: { Title: `รายงานกิจกรรม ${snapshot.activity.name} รุ่นที่ ${version}` } });
  const done = new Promise<Buffer>((resolve, reject) => {
    const parts: Buffer[] = [];
    doc.on('data', (d: Buffer) => parts.push(d)).on('end', () => resolve(Buffer.concat(parts))).on('error', reject);
  });
  doc.registerFont('regular', font('400Regular/Sarabun_400Regular')).registerFont('bold', font('700Bold/Sarabun_700Bold'));
  const left = 56, labelWidth = 140, right = doc.page.width - 56, valueWidth = right - left - labelWidth;
  const bottom = () => doc.page.height - 64;

  doc.font('bold').fontSize(18).text('รายงานผลกิจกรรม', { align: 'center' });
  doc.fontSize(14).text(wrap(snapshot.activity.name), { align: 'center' });
  doc.font('regular').fontSize(10).fillColor('#444').moveDown(0.3);
  doc.text(`รุ่นที่ ${version} · สถานะ ${STATUS_LABEL[status]} · ข้อมูล ณ ${thaiDateTime(dataAsOf)}`, { align: 'center' });
  if (certifiedAt) doc.text(`ตรวจรับรองโดย ${certifiedByName} เมื่อ ${thaiDateTime(certifiedAt)}`, { align: 'center' });
  doc.fillColor('black');

  const rowHeight = ([label, value]: [string, string]) => Math.max(
    doc.font('bold').fontSize(11).heightOfString(label, { width: labelWidth - 10 }), doc.font('regular').heightOfString(wrap(value), { width: valueWidth }));
  const mustFit = (row: [string, string]) => Math.min(rowHeight(row), 200); // a longer text may run over the page

  for (const { title, rows } of reportSections(report)) {
    doc.y += 12;
    if (doc.y + 30 + mustFit(rows[0]) > bottom()) doc.addPage(); // keep a heading with its first row
    doc.font('bold').fontSize(13).text(title, left);
    doc.moveTo(left, doc.y + 2).lineTo(right, doc.y + 2).lineWidth(0.8).strokeColor('#222').stroke();
    doc.y += 8;
    for (const row of rows) {
      const [label, value] = row;
      if (doc.y + mustFit(row) > bottom()) doc.addPage();
      const top = doc.y, page = doc.bufferedPageRange().count;
      doc.font('bold').fontSize(11).text(label, left, top, { width: labelWidth - 10 });
      const labelEnd = doc.y;
      doc.font('regular').text(wrap(value), left + labelWidth, top, { width: valueWidth });
      if (doc.bufferedPageRange().count === page) doc.y = Math.max(doc.y, labelEnd);
      doc.y += 5;
    }
  }

  const { count: pages } = doc.bufferedPageRange();
  for (let i = 0; i < pages; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0; // the footer sits inside the margin
    doc.font('regular').fontSize(9).fillColor('#444')
      .text(`รุ่นที่ ${version} · ${STATUS_LABEL[status]} · ข้อมูล ณ ${thaiDateTime(dataAsOf)}`, left, doc.page.height - 44, { lineBreak: false })
      .text(`หน้า ${i + 1}/${pages}`, left, doc.page.height - 44, { width: right - left, align: 'right', lineBreak: false });
  }
  doc.end();
  return done;
}
