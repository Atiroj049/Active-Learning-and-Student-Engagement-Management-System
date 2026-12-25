"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, formatDate, formatDateTime, type Activity, type ApiError, type AttendanceChange } from "@/lib/api";

// SC-12 (P5-FR03.03, P5-N02.02): newest change first
export default function AttendanceHistoryPage() {
  const { id } = useParams<{ id: string }>();
  const [activity, setActivity] = useState<Activity | null>(null);
  const [rows, setRows] = useState<AttendanceChange[] | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api<Activity>(`/activities/${id}`).then((r) => r.ok && setActivity(r.data)).catch(() => {});
    api<AttendanceChange[] & ApiError>(`/activities/${id}/attendance/history`)
      .then((r) => (r.ok ? setRows(r.data) : setError(r.data?.message ?? "โหลดประวัติไม่สำเร็จ กรุณาลองใหม่")))
      .catch(() => setError("เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่"));
  }, [id]);

  const shown = (rows ?? []).filter((r) => `${r.studentRef} ${r.displayName}`.includes(q.trim()));
  const value = (v: AttendanceChange["old"]) => (
    <><span className="block">{v.attended ? "เข้าร่วม" : "ไม่เข้าร่วม"}{activity?.countsHours && ` · ${v.hours} ชม.`}</span><span className="block break-words text-muted-foreground">{v.evidence}</span></>
  );

  return (
    <>
      <nav aria-label="breadcrumb" className="mb-3 text-sm text-muted-foreground">
        <Link href={`/organizer/attendance?activity=${id}`} className="hover:underline">บันทึกการเข้าร่วม</Link> / ประวัติการแก้ไข
      </nav>
      <PageTitle title="ประวัติการแก้ไขการเข้าร่วม" sub={activity?.name} />
      {error ? <Alert tone="no" title={error} /> : rows === null ? <p className="text-muted-foreground">กำลังโหลด…</p> : (
        <Card className="p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">แก้ไข {rows.length} ครั้ง</h2>
            <Input aria-label="ค้นหารหัสหรือชื่อนักศึกษา" placeholder="ค้นหารหัสหรือชื่อนักศึกษา" className="max-w-xs" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {shown.length === 0 ? <p className="py-6 text-center text-muted-foreground">{rows.length ? "ไม่พบนักศึกษาที่ค้นหา" : "ยังไม่มีการแก้ไข"}</p> : (
            <table className="responsive-table w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 font-medium">นักศึกษา</th><th className="font-medium">วันกิจกรรม</th><th className="font-medium">ค่าเดิม</th>
                  <th className="font-medium">ค่าใหม่</th><th className="font-medium">เหตุผล</th><th className="font-medium">ผู้แก้ไขและเวลา</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={`${r.studentRef}${r.day}${r.changedAt}`} className="border-b align-top last:border-0">
                    <td className="py-2"><span className="text-left"><b className="font-medium">{r.displayName}</b><br /><span className="text-muted-foreground">{r.studentRef}</span></span></td>
                    <td className="py-2" data-label="วันกิจกรรม">{formatDate(r.day)}</td>
                    <td className="py-2" data-label="ค่าเดิม"><span className="min-w-0">{value(r.old)}</span></td>
                    <td className="py-2" data-label="ค่าใหม่"><span className="min-w-0">{value(r.new)}</span></td>
                    <td className="py-2" data-label="เหตุผล"><span className="min-w-0 break-words">{r.reason}</span></td>
                    <td className="py-2" data-label="ผู้แก้ไขและเวลา"><span>{r.changedByName}<br /><span className="text-muted-foreground">{formatDateTime(r.changedAt)}</span></span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}
    </>
  );
}
