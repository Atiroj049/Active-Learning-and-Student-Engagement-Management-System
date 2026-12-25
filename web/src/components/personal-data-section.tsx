"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { api, formatDate, formatDateTime, type Activity, type ApiError } from "@/lib/api";

type Purged = { deletedAt: string; counts: { registrations: number; attendance: number; reflectionAnswers: number; evidenceFiles: number } };

// DR-04: the API knows the retention time and refuses while it is not over
export function PersonalDataSection({ activity }: { activity: Activity }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Purged | null>(null);
  const [error, setError] = useState("");
  const deletedAt = done?.deletedAt ?? activity.personalDataDeletedAt;

  async function purge() {
    setBusy(true);
    setError("");
    const r = await api<Purged & ApiError>(`/activities/${activity.id}/personal-data`, { method: "DELETE" }).catch(() => null);
    setBusy(false);
    setOpen(false);
    if (r?.ok) setDone(r.data);
    else setError(r?.data?.message ?? "ลบข้อมูลไม่สำเร็จ กรุณาลองใหม่");
  }

  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold">ข้อมูลรายบุคคลของกิจกรรมนี้</h2>
      {deletedAt ? (
        <Alert tone="ok" className="mt-2" title={`ลบข้อมูลรายบุคคลแล้วเมื่อ ${formatDateTime(deletedAt)}`}>
          {done && `ลงทะเบียน ${done.counts.registrations} รายการ การเข้าร่วม ${done.counts.attendance} รายการ คำตอบ Reflection ${done.counts.reflectionAnswers} ชุด ไฟล์หลักฐาน ${done.counts.evidenceFiles} ไฟล์ `}
          รายงานที่จัดทำไว้ยังอยู่
        </Alert>
      ) : (
        <>
          <p className="mb-3 mt-1 text-sm text-muted-foreground">เก็บไว้ 4 ปีหลังวันสุดท้ายของกิจกรรม ({formatDate(activity.days.at(-1)!.day)}) เมื่อครบกำหนดแล้วจึงลบได้</p>
          <Button variant="outline" size="sm" onClick={() => setOpen(true)}>ลบข้อมูลรายบุคคล…</Button>
          <div aria-live="polite">{error && <Alert tone="no" title={error} className="mt-3" />}</div>
        </>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title="ลบข้อมูลรายบุคคลของกิจกรรมนี้">
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>ลบรายชื่อผู้ลงทะเบียน การเข้าร่วม ชั่วโมง ประวัติการแก้ไข คำตอบ Reflection และไฟล์หลักฐานทั้งหมด</li>
          <li>เก็บข้อมูลกิจกรรมและรายงานที่มีเฉพาะข้อมูลรวมไว้</li>
          <li><b>กู้คืนไม่ได้</b> ดาวน์โหลดไฟล์ที่ต้องใช้ก่อนลบ</li>
        </ul>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>ยกเลิก</Button>
          <Button disabled={busy} className="bg-destructive hover:bg-destructive/90" onClick={purge}>{busy ? "กำลังลบ…" : "ยืนยันลบถาวร"}</Button>
        </div>
      </Dialog>
    </Card>
  );
}
