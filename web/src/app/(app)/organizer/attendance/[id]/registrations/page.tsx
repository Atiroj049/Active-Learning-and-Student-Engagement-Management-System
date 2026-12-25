"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { api, formatDateTime, type Activity, type ApiError, type Registration } from "@/lib/api";

// Who registered, for the organizer and the recorders of this activity
export default function RegistrationsPage() {
  const { id } = useParams<{ id: string }>();
  const [activity, setActivity] = useState<Activity | null>(null);
  const [rows, setRows] = useState<Registration[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Activity>(`/activities/${id}`).then((r) => r.ok && setActivity(r.data)).catch(() => {});
    api<Registration[] & ApiError>(`/activities/${id}/registrations`)
      .then((r) => (r.ok ? setRows(r.data) : setError(r.data?.message ?? "โหลดรายชื่อไม่สำเร็จ กรุณาลองใหม่")))
      .catch(() => setError("เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่"));
  }, [id]);

  return (
    <>
      <nav aria-label="breadcrumb" className="mb-3 text-sm text-muted-foreground">
        <Link href={`/organizer/attendance?activity=${id}`} className="hover:underline">บันทึกการเข้าร่วม</Link> / รายชื่อผู้ลงทะเบียน
      </nav>
      <PageTitle title="รายชื่อผู้ลงทะเบียน" sub={activity?.name} />
      {error ? <Alert tone="no" title={error} /> : rows === null ? <p className="text-muted-foreground">กำลังโหลด…</p> : (
        <Card className="p-4">
          <h2 className="mb-2 text-lg font-semibold">ลงทะเบียนแล้ว {rows.length} คน{activity?.capacity ? ` จาก ${activity.capacity} ที่นั่ง` : ""}</h2>
          {rows.length === 0 ? (
            <p className="py-6 text-center text-muted-foreground">{activity?.personalDataDeletedAt ? "ข้อมูลรายบุคคลของกิจกรรมนี้ถูกลบตามระยะเก็บรักษาแล้ว" : "ยังไม่มีผู้ลงทะเบียน"}</p>
          ) : (
            <table className="responsive-table w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr className="border-b"><th className="py-2 font-medium">ชื่อ</th><th className="font-medium">รหัสนักศึกษา</th><th className="font-medium">ลงทะเบียนเมื่อ</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.studentRef} className="border-b last:border-0">
                    <td className="py-2 font-medium">{r.displayName}</td>
                    <td data-label="รหัสนักศึกษา">{r.studentRef}</td>
                    <td data-label="ลงทะเบียนเมื่อ">{formatDateTime(r.registeredAt)}</td>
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
