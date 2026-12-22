"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { ActivityCardHead, typeLabel } from "@/components/activity-status";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { buttonVariants } from "@/components/ui/button";
import { selectClass } from "@/lib/utils";
import { api, type ActivitySummary, type Reference } from "@/lib/api";


export default function ActivitiesPage() {
  const [items, setItems] = useState<ActivitySummary[] | null>(null);
  const [ref, setRef] = useState<Reference | null>(null);
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [open, setOpen] = useState("");

  useEffect(() => {
    api<ActivitySummary[]>("/activities").then((r) => setItems(r.ok ? r.data : []));
    api<Reference>("/reference").then((r) => r.ok && setRef(r.data));
  }, []);

  const shown = useMemo(() => (items ?? []).filter((a) =>
    (!q || `${a.name} ${a.location}`.toLowerCase().includes(q.toLowerCase()))
    && (!type || a.activityType === type)
    && (!open || String(a.registrationOpen) === open)), [items, q, type, open]);

  return (
    <>
      <PageTitle title="รายการกิจกรรม" sub="กิจกรรมที่หลักสูตรรับผิดชอบ" />
      <Card className="mb-4 grid gap-3 p-4 md:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="q">ค้นหากิจกรรม</Label>
          <Input id="q" placeholder="ชื่อกิจกรรม หรือสถานที่" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="type">ประเภท</Label>
          <select id="type" className={selectClass} value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">ทุกประเภท</option>
            {ref?.activityTypes.map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="open">การรับลงทะเบียน</Label>
          <select id="open" className={selectClass} value={open} onChange={(e) => setOpen(e.target.value)}>
            <option value="">ทั้งหมด</option>
            <option value="true">เปิดรับ</option>
            <option value="false">ปิดรับ</option>
          </select>
        </div>
      </Card>

      {items === null ? <p className="text-muted-foreground">กำลังโหลด…</p>
        : shown.length === 0 ? (
          <Card className="p-8 text-center text-muted-foreground">
            {items.length === 0 ? "ยังไม่มีกิจกรรม" : "ไม่พบกิจกรรมที่ตรงกับตัวกรอง"}
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {shown.map((a) => (
              <Card key={a.id} className="flex flex-col gap-2 p-5">
                <ActivityCardHead a={a} typeName={typeLabel(ref, a.activityType)} />
                <div className="mt-auto flex items-center justify-between gap-3 pt-2">
                  <span className="text-sm">{a.capacity ? `รับ ${a.capacity} คน` : "ไม่จำกัดจำนวน"}</span>
                  <Link href={`/activities/${a.id}`} className={buttonVariants({ variant: a.registrationOpen ? "default" : "outline", size: "sm" })}>
                    ดูรายละเอียด
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        )}
    </>
  );
}
