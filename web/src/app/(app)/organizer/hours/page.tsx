"use client";

import { useEffect, useState } from "react";
import { PageTitle } from "@/components/app-shell";
import { RangePicker, type Range } from "@/components/range-picker";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, type ApiError, type HoursSummary } from "@/lib/api";

// SC-15 (P5-FR05.03)
export default function HoursSummaryPage() {
  const [data, setData] = useState<HoursSummary | null>(null);
  const [range, setRange] = useState<Range | null>(null); // null = the current term, which the API knows
  const [q, setQ] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let stale = false; // a slow answer for an older range must not replace the newer one
    api<HoursSummary & ApiError>(`/summary/hours?${new URLSearchParams(range ?? {})}`).then((r) => {
      if (stale) return;
      if (!r.ok) return setError(r.data?.errors?.to ?? r.data?.message ?? "โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่");
      setError("");
      setData(r.data);
    }).catch(() => setError("เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่"));
    return () => { stale = true; };
  }, [range]);

  const shown = data?.students.filter((s) => `${s.studentRef} ${s.displayName}`.includes(q.trim())) ?? [];
  return (
    <>
      <PageTitle title="สรุปชั่วโมงรายบุคคล" sub="เฉพาะกิจกรรมที่คุณรับผิดชอบ · ไม่ใช่การรับรองชั่วโมงอย่างเป็นทางการ" />
      {!data ? error ? <Alert tone="no" title={error} /> : <p className="text-muted-foreground">กำลังโหลด…</p> : (
        <>
          <RangePicker range={range ?? data} onChange={setRange} error={error} />
          <Card className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">นักศึกษา {data.students.length} คน</h2>
              <Input aria-label="ค้นหารหัสหรือชื่อนักศึกษา" placeholder="ค้นหารหัสหรือชื่อนักศึกษา" className="max-w-xs" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            {shown.length === 0 ? (
              <p className="py-6 text-center text-muted-foreground">{data.students.length ? "ไม่พบนักศึกษาที่ค้นหา" : "ไม่มีผู้ลงทะเบียนในช่วงนี้"}</p>
            ) : (
              <table className="responsive-table w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr className="border-b"><th className="py-2 font-medium">ชื่อ</th><th className="font-medium">รหัสนักศึกษา</th><th className="font-medium">ชั่วโมงที่รวมยอดแล้ว</th><th className="font-medium">รายการรอตรวจสอบ</th></tr>
                </thead>
                <tbody>
                  {shown.map((s) => (
                    <tr key={s.studentRef} className="border-b last:border-0">
                      <td className="py-2 font-medium">{s.displayName}</td>
                      <td data-label="รหัสนักศึกษา">{s.studentRef}</td>
                      <td data-label="ชั่วโมงที่รวมยอดแล้ว">{s.verifiedHours === null ? "—" : `${s.verifiedHours} ชม.`}</td>
                      <td data-label="รายการรอตรวจสอบ">{s.pendingCount ? <Badge tone="warn">{s.pendingCount} รายการ</Badge> : "ไม่มี"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="mt-2 text-xs text-muted-foreground">“—” หมายถึงยังไม่มีรายการที่ตรวจสอบแล้ว ระบบไม่แสดงเป็น 0 · 1 รายการ = 1 วันกิจกรรม</p>
          </Card>
        </>
      )}
    </>
  );
}
