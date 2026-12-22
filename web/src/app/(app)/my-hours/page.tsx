"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { api, formatDate, type MyHours } from "@/lib/api";

// Wireframe 03 (hours part). shortcut: the Reflection table and the semester filter come with the reflection/summary slices
export default function MyHoursPage() {
  const [data, setData] = useState<MyHours | null>(null);
  useEffect(() => {
    api<MyHours>("/me/hours").then((r) => r.ok && setData(r.data));
  }, []);
  if (!data) return <p className="text-muted-foreground">กำลังโหลด…</p>;

  return (
    <>
      <PageTitle title="ประวัติชั่วโมงของฉัน" sub="ข้อมูลจากระบบ P5 เท่านั้น · ไม่ใช่การรับรองชั่วโมงอย่างเป็นทางการ" />
      <div className="mb-4 grid gap-4 sm:grid-cols-2">
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">ชั่วโมงที่รวมยอดแล้ว</p>
          <p className="text-3xl font-semibold">{data.totalHours} ชม.</p>
          <p className="text-xs text-muted-foreground">เฉพาะรายการ “ตรวจสอบแล้ว”</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">รายการรอตรวจสอบ</p>
          <p className="text-3xl font-semibold">{data.pendingCount} รายการ</p>
          <p className="text-xs text-muted-foreground">ยังไม่รวมในยอด</p>
        </Card>
      </div>
      <Card className="p-4">
        <h2 className="mb-2 text-lg font-semibold">รายการชั่วโมง (1 แถวต่อวันกิจกรรม)</h2>
        {data.rows.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground">ยังไม่ได้ลงทะเบียนกิจกรรม <Link href="/activities" className="underline">ดูรายการกิจกรรม</Link></p>
        ) : (
          <table className="responsive-table w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr className="border-b"><th className="py-2 font-medium">กิจกรรม</th><th className="font-medium">วันกิจกรรม</th><th className="font-medium">การเข้าร่วม</th><th className="font-medium">ชั่วโมง</th><th className="font-medium">สถานะ</th></tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={`${r.activityId}-${r.day}`} className="border-b last:border-0">
                  <td className="py-2"><Link href={`/activities/${r.activityId}`} className="hover:underline">{r.activityName}</Link></td>
                  <td data-label="วันกิจกรรม">{formatDate(r.day)}</td>
                  <td data-label="การเข้าร่วม">{r.attended === null ? "ยังไม่บันทึก" : !r.attended ? "ไม่เข้าร่วม" : r.countsHours ? "เข้าร่วม" : "เข้าร่วม (ไม่นับชั่วโมง)"}</td>
                  <td data-label="ชั่วโมง">{r.status === "pending" ? "—" : r.hours}</td>
                  <td data-label="สถานะ">{r.status === "verified" ? <Badge tone="ok">ตรวจสอบแล้ว</Badge> : <Badge tone="warn">รอตรวจสอบ</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-2 text-xs text-muted-foreground">“—” หมายถึงยังไม่มีข้อมูลหรือรอตรวจสอบ ระบบไม่แสดงเป็น 0</p>
      </Card>
    </>
  );
}
