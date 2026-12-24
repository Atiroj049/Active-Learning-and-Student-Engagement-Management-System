"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { typeLabel } from "@/components/activity-status";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { api, formatDate, formatDateTime, formatSize, REPORT_STATUS, type ApiError, type Reference, type Report } from "@/lib/api";

const NO_DATA = "ไม่มีข้อมูล";
const count = (n: number | null, unit: string) => (n === null ? NO_DATA : `${n.toLocaleString("en-US")} ${unit}`);

// SC-14 (P5-CFR03.03): the same content as the PDF. Keep both in step: reportSections in api/src/modules/report/report.pdf.ts
function sections({ snapshot: { activity: a, totals: t, outcome, evidence } }: Report, ref: Reference): [string, [string, string][]][] {
  return [
    ["ข้อมูลกิจกรรม", [
      ["ชื่อกิจกรรม", a.name],
      ["ประเภท", typeLabel(ref, a.activityType)],
      ["เป้าหมาย", a.goal],
      ["วันและเวลา", a.days.map((d) => `${formatDate(d.day)} เวลา ${d.startsAt}–${d.endsAt} น.`).join("\n")],
      ["สถานที่", a.location],
      ["ผู้จัดกิจกรรม", a.organizerName],
      ["เลขอ้างอิงการอนุมัติ", a.approvalRef ?? "ไม่ต้องขออนุมัติ"],
      ["รหัสกิจกรรมของหน่วยงาน", a.unitActivityCode ?? NO_DATA],
      ["PLO/CLO ที่เกี่ยวข้อง", a.outcomes.map((o) => `${o.courseCode ? `${o.courseCode} ` : ""}${o.code} (รุ่น ${o.version})`).join(", ") || NO_DATA],
      ["เกณฑ์ชั่วโมง", a.hoursCriteriaSource ?? "กิจกรรมนี้ไม่นับชั่วโมง"],
    ]],
    ["จำนวนและชั่วโมง", [
      ["จำนวนรับ", a.capacity === null ? "ไม่จำกัด" : count(a.capacity, "คน")],
      ["ผู้ลงทะเบียน", count(t.registeredCount, "คน")],
      ["ผู้เข้าร่วม", count(t.attendedCount, "คน")],
      ["ชั่วโมงที่ตรวจสอบแล้ว", !a.countsHours ? "กิจกรรมนี้ไม่นับชั่วโมง" : t.attendedCount === null ? NO_DATA : count(t.totalVerifiedHours, "ชั่วโมง")],
      ["รายการรอตรวจสอบ", count(t.pendingCount, "รายการ")],
      ["ผู้ตอบ Reflection", count(t.reflectionCount, "คน")],
    ]],
    ["ผลของกิจกรรม", [
      ["ผลตามเป้าหมาย", outcome?.result || NO_DATA],
      ["ข้อเสนอปรับปรุง", outcome?.improvement || NO_DATA],
      ["สรุป Reflection", outcome?.reflectionSummary || NO_DATA],
    ]],
    ["รายการหลักฐาน", evidence.length ? evidence.map((f, i) => [`ไฟล์ที่ ${i + 1}`, `${f.name} (รุ่น ${f.version}, ${formatSize(f.size)})`]) : [["ไฟล์หลักฐาน", NO_DATA]]],
  ];
}

export default function PrintReportPage() {
  const { id } = useParams<{ id: string }>();
  const [report, setReport] = useState<Report | null>(null);
  const [ref, setRef] = useState<Reference | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api<Report & ApiError>(`/reports/${id}`), api<Reference>("/reference")]).then(([r, reference]) => {
      if (!r.ok || !reference.ok) return setError(r.data?.message ?? "โหลดรายงานไม่สำเร็จ กรุณาลองใหม่");
      setReport(r.data);
      setRef(reference.data);
    }).catch(() => setError("เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่"));
  }, [id]);

  if (error) return <Alert tone="no" title={error} />;
  if (!report || !ref) return <p className="text-muted-foreground">กำลังโหลด…</p>;
  return (
    <div className="mx-auto max-w-[800px]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <nav aria-label="breadcrumb" className="text-sm text-muted-foreground">
          <Link href={`/organizer/activities/${report.activityId}/summary`} className="hover:underline">สรุปผล</Link> / หน้าพิมพ์รายงาน
        </nav>
        <Button onClick={() => window.print()}>พิมพ์</Button>
      </div>
      <article className="rounded-xl border bg-card p-6 print:rounded-none print:border-0 print:p-0">
        <header className="mb-4 text-center">
          <h1 className="text-2xl font-semibold">รายงานผลกิจกรรม</h1>
          <p className="text-lg font-semibold">{report.snapshot.activity.name}</p>
          <p className="text-sm text-muted-foreground">รุ่นที่ {report.version} · สถานะ {REPORT_STATUS[report.status]} · ข้อมูล ณ {formatDateTime(report.dataAsOf)}</p>
          {report.certifiedAt && <p className="text-sm text-muted-foreground">ตรวจรับรองโดย {report.certifiedByName} เมื่อ {formatDateTime(report.certifiedAt)}</p>}
        </header>
        {sections(report, ref).map(([title, rows]) => (
          <section key={title} className="mb-5">
            <h2 className="mb-2 break-after-avoid border-b border-foreground pb-1 text-lg font-semibold">{title}</h2>
            <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[11rem_1fr] print:grid-cols-[11rem_1fr]">
              {rows.map(([label, value]) => (
                <div key={label} className="contents"><dt className="font-semibold">{label}</dt><dd className="mb-1 min-w-0 whitespace-pre-line break-words sm:mb-0">{value}</dd></div>
              ))}
            </dl>
          </section>
        ))}
      </article>
    </div>
  );
}
