"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { RangePicker, type Range } from "@/components/range-picker";
import { ReflectionStatus } from "@/components/reflection-status";
import { api, formatDate, formatDateTime, type ApiError, type MyHours, type ReflectionForm } from "@/lib/api";

// SC-03 (P5-FR05.02, P5-FR05.03)
type MyReflection = { id: number; name: string; form: ReflectionForm };

export default function MyHoursPage() {
  const [data, setData] = useState<MyHours | null>(null);
  const [reflections, setReflections] = useState<MyReflection[] | null>(null);
  const [range, setRange] = useState<Range | null>(null); // null = the current term, which the API knows
  const [error, setError] = useState("");
  useEffect(() => {
    let stale = false; // a slow answer for an older range must not replace the newer one
    api<MyHours & ApiError>(`/me/hours?${new URLSearchParams(range ?? {})}`).then(async (r) => {
      if (stale) return;
      if (!r.ok) return setError(r.data?.errors?.to ?? r.data?.message ?? "โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่");
      setError("");
      setData(r.data);
      // shortcut: one request per attended activity, add a list endpoint when students have dozens
      const attended = new Map(r.data.rows.filter((x) => x.attended).map((x) => [x.activityId, x.activityName]));
      const forms = await Promise.all([...attended].map(async ([id, name]) => ({ id, name, r: await api<ReflectionForm>(`/activities/${id}/reflection`) })));
      if (!stale) setReflections(forms.filter((f) => f.r.ok).map((f) => ({ id: f.id, name: f.name, form: f.r.data })));
    }).catch(() => setError("เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่"));
    return () => { stale = true; };
  }, [range]);
  if (!data) return error ? <Alert tone="no" title={error} /> : <p className="text-muted-foreground">กำลังโหลด…</p>;

  return (
    <>
      <PageTitle title="ประวัติชั่วโมงของฉัน" sub="ข้อมูลจากระบบ P5 เท่านั้น · ไม่ใช่การรับรองชั่วโมงอย่างเป็นทางการ" />
      <RangePicker range={range ?? data} onChange={setRange} error={error} />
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
          <p className="py-6 text-center text-muted-foreground">ไม่มีกิจกรรมที่ลงทะเบียนในช่วงนี้ <Link href="/activities" className="underline">ดูรายการกิจกรรม</Link></p>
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
      <Card className="mt-4 p-4">
        <h2 className="mb-2 text-lg font-semibold">Reflection (1 ชุดต่อกิจกรรม)</h2>
        {reflections === null ? <p className="text-muted-foreground">กำลังโหลด…</p> : reflections.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground">ไม่มี Reflection ของกิจกรรมในช่วงนี้ จะแสดงเมื่อคุณถูกบันทึกว่าเข้าร่วมและผู้จัดกำหนดคำถามแล้ว</p>
        ) : (
          <table className="responsive-table w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr className="border-b"><th className="py-2 font-medium">กิจกรรม</th><th className="font-medium">ช่วงเปิดรับ</th><th className="font-medium">สถานะ</th><th><span className="sr-only">การทำงาน</span></th></tr>
            </thead>
            <tbody>
              {reflections.map(({ id, name, form }) => {
                const sent = form.myAnswer?.status === "submitted";
                return (
                  <tr key={id} className="border-b last:border-0">
                    <td className="py-2">{name}</td>
                    <td data-label="ช่วงเปิดรับ">{formatDateTime(form.opensAt)} – {formatDateTime(form.closesAt)}</td>
                    <td data-label="สถานะ"><ReflectionStatus status={form.myAnswer?.status} /></td>
                    <td className="py-2 text-right">
                      {form.open || sent ? (
                        <Link href={`/my-hours/${id}/reflection`} className={buttonVariants({ size: "sm", variant: sent ? "outline" : "default" })}>
                          {!sent ? "ตอบ Reflection" : form.open ? "ดูหรือแก้คำตอบ" : "ดูคำตอบ"}<span className="sr-only"> {name}</span>
                        </Link>
                      ) : <span className="text-muted-foreground">{new Date(form.opensAt) > new Date() ? "ยังไม่เปิดรับ" : "ปิดรับแล้ว"}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
