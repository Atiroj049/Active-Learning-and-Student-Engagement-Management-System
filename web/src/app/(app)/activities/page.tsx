"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { ActivitySearch } from "@/components/activity-search";
import { ActivityCardHead, typeLabel } from "@/components/activity-status";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { selectClass } from "@/lib/utils";
import { api, type ActivitySummary, type ApiError, type Reference } from "@/lib/api";


// SC-01: list, search (P5-FR01.08) and pins (P5-FR02.08)
export default function ActivitiesPage() {
  const [items, setItems] = useState<ActivitySummary[] | null>(null);
  const [ref, setRef] = useState<Reference | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [type, setType] = useState("");
  const [open, setOpen] = useState("");

  const load = useCallback((search: string) => api<ActivitySummary[] & ApiError>(`/activities?${search}`).then((r) => {
    if (!r.ok) return r.data?.message ?? "โหลดรายการกิจกรรมไม่สำเร็จ กรุณาลองใหม่";
    setItems(r.data);
    setQuery(search);
    return "";
  }).catch(() => "เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่"), []);

  useEffect(() => {
    load("").then(setError);
    api<Reference>("/reference").then((r) => r.ok && setRef(r.data));
  }, [load]);

  async function pin(a: ActivitySummary) {
    const r = await api<ApiError | null>(`/activities/${a.id}/pin`, { method: a.pinned ? "DELETE" : "PUT" }).catch(() => null);
    setError(r?.ok ? await load(query) : r?.data?.message ?? "เปลี่ยนการปักหมุดไม่สำเร็จ กรุณาลองใหม่");
  }

  const shown = (items ?? []).filter((a) => (!type || a.activityType === type) && (!open || String(a.registrationOpen) === open));

  return (
    <>
      <PageTitle title="รายการกิจกรรม" sub="กิจกรรมที่หลักสูตรรับผิดชอบ" />
      <ActivitySearch onSearch={load}>
        <div className="mt-3 grid grid-cols-2 gap-3 border-t pt-3">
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
        </div>
      </ActivitySearch>
      {error && <Alert tone="no" title={error} className="mb-4" />}

      {items === null ? !error && <p className="text-muted-foreground">กำลังโหลด…</p>
        : shown.length === 0 ? (
          <Card className="p-8 text-center text-muted-foreground">
            {items.length === 0 && !query ? "ยังไม่มีกิจกรรม" : "ไม่พบกิจกรรมที่ตรงกับตัวกรอง"}
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {shown.map((a) => (
              <Card key={a.id} className="flex flex-col gap-2 p-5">
                <ActivityCardHead a={a} typeName={typeLabel(ref, a.activityType)} />
                <div className="mt-auto flex items-center justify-between gap-3 pt-2">
                  <span className="text-sm">{a.capacity ? `รับ ${a.capacity} คน` : "ไม่จำกัดจำนวน"}</span>
                  <span className="flex gap-2">
                    {a.pinned !== undefined && (
                      <Button variant="outline" size="sm" onClick={() => pin(a)}>
                        {a.pinned ? "★ เลิกปักหมุด" : "☆ ปักหมุด"}<span className="sr-only"> {a.name}</span>
                      </Button>
                    )}
                    <Link href={`/activities/${a.id}`} className={buttonVariants({ variant: a.registrationOpen ? "default" : "outline", size: "sm" })}>
                      ดูรายละเอียด<span className="sr-only"> {a.name}</span>
                    </Link>
                  </span>
                </div>
              </Card>
            ))}
          </div>
        )}
    </>
  );
}
