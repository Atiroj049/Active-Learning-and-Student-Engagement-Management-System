"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { useActivitySearch } from "@/components/activity-search";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { ActivityCardHead, typeLabel } from "@/components/activity-status";
import { api, REPORT_STATUS, type ActivitySummary, type ApiError, type Reference } from "@/lib/api";

export default function MyActivitiesPage() {
  const [items, setItems] = useState<ActivitySummary[] | null>(null);
  const [ref, setRef] = useState<Reference | null>(null);
  const [error, setError] = useState("");

  const { found, searching, searchError, searchBox } = useActivitySearch(items);
  const load = useCallback(() => api<ActivitySummary[] & ApiError>("/activities?mine=1").then((r) => {
    if (!r.ok) return r.data?.message ?? "โหลดรายการกิจกรรมไม่สำเร็จ กรุณาลองใหม่";
    setItems(r.data);
    return "";
  }).catch(() => "เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่"), []);

  useEffect(() => {
    load().then(setError);
    api<Reference>("/reference").then((r) => r.ok && setRef(r.data)).catch(() => {});
  }, [load]);

  // FR02.01: the new state applies to registration requests received after this change
  async function toggle(a: ActivitySummary, open: boolean) {
    setError("");
    const r = await api<{ registrationOpen: boolean; message?: string }>(`/activities/${a.id}/registration`, {
      method: "PATCH", body: JSON.stringify({ open }),
    }).catch(() => null);
    if (!r) return setError("เชื่อมต่อระบบไม่ได้ สถานะรับลงทะเบียนยังไม่เปลี่ยน กรุณาลองใหม่");
    if (!r.ok) return setError(r.data?.message ?? "เปลี่ยนสถานะไม่สำเร็จ");
    setItems((list) => list!.map((x) => (x.id === a.id ? { ...x, registrationOpen: r.data.registrationOpen } : x)));
  }

  return (
    <>
      <PageTitle title="กิจกรรมของฉัน" sub="เฉพาะกิจกรรมที่คุณรับผิดชอบ">
        <Link href="/organizer/activities/new" className={buttonVariants()}>+ สร้างกิจกรรม</Link>
      </PageTitle>
      <Card className="mb-4 p-4">{searchBox}</Card>
      {(error || searchError) && <Alert tone="no" title={error || searchError} className="mb-3" />}
      {items === null ? !error && <p className="text-muted-foreground">กำลังโหลด…</p>
        : found.length === 0 ? (
          <Card className="p-8 text-center text-muted-foreground">{searching ? "กำลังค้นหา…" : items.length ? "ไม่พบกิจกรรมที่ตรงกับคำค้น" : "ยังไม่มีกิจกรรม กด “+ สร้างกิจกรรม” เพื่อเริ่ม"}</Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {found.map((a) => (
              <Card key={a.id} className="flex flex-col gap-2 p-5">
                <ActivityCardHead a={a} typeName={typeLabel(ref, a.activityType)} />
                <dl className="grid grid-cols-3 gap-2 border-t pt-3 text-sm">
                  <div><dt className="text-muted-foreground">ลงทะเบียน/รับ</dt><dd><Link href={`/organizer/attendance/${a.id}/registrations`} className="underline">{a.registeredCount}/{a.capacity ?? "ไม่จำกัด"}<span className="sr-only"> ดูรายชื่อผู้ลงทะเบียน {a.name}</span></Link></dd></div>
                  <div><dt className="text-muted-foreground">รอตรวจสอบ</dt><dd>{a.pendingCount} รายการ</dd></div>
                  <div><dt className="text-muted-foreground">รายงานล่าสุด</dt><dd>{a.latestReport ? `รุ่น ${a.latestReport.version} · ${REPORT_STATUS[a.latestReport.status]}` : "ยังไม่มี"}</dd></div>
                </dl>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-2">
                  <span className="flex items-center gap-2 text-sm">
                    รับลงทะเบียน
                    <Switch checked={a.registrationOpen} onChange={(v) => toggle(a, v)} label={`รับลงทะเบียน: ${a.name}`} />
                  </span>
                  <span className="flex flex-wrap gap-2">
                    <Link href={`/organizer/attendance?activity=${a.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                      บันทึกการเข้าร่วม<span className="sr-only"> {a.name}</span>
                    </Link>
                    <Link href={`/organizer/activities/${a.id}/recorders`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                      ผู้บันทึก<span className="sr-only"> {a.name}</span>
                    </Link>
                    <Link href={`/organizer/activities/${a.id}/summary`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                      สรุปผล<span className="sr-only"> {a.name}</span>
                    </Link>
                    <Link href={`/organizer/activities/${a.id}/evidence`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                      หลักฐาน<span className="sr-only"> {a.name}</span>
                    </Link>
                    <Link href={`/activities/${a.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                      ดูรายละเอียด<span className="sr-only"> {a.name}</span>
                    </Link>
                    <Link href={`/organizer/activities/${a.id}/edit`} className={buttonVariants({ size: "sm" })}>
                      แก้ไข<span className="sr-only"> {a.name}</span>
                    </Link>
                  </span>
                </div>
              </Card>
            ))}
          </div>
        )}
      <p className="mt-3 text-sm text-muted-foreground">สวิตช์รับลงทะเบียนมีผลกับคำขอที่ได้รับหลังเวลาที่เปลี่ยน</p>
    </>
  );
}
