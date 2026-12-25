"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, formatDateTime, type Activity, type RecorderGrant } from "@/lib/api";

// SC-10: the organizer grants or revokes recorders of one activity (P5-FR03.09)
export default function RecordersPage() {
  const { id } = useParams<{ id: string }>();
  const [name, setName] = useState("");
  const [grants, setGrants] = useState<RecorderGrant[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [ref, setRef] = useState("");
  const [result, setResult] = useState<{ tone: "ok" | "no"; title: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Activity>(`/activities/${id}`).then((r) => r.ok && setName(r.data.name));
    api<RecorderGrant[] & { message?: string }>(`/activities/${id}/recorders`)
      .then((r) => (r.ok ? setGrants(r.data) : setLoadError(r.data?.message ?? "โหลดรายชื่อผู้บันทึกไม่สำเร็จ กรุณาลองใหม่")))
      .catch(() => setLoadError("เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่"));
  }, [id]);

  async function change(method: "PUT" | "DELETE", accountRef: string) {
    setBusy(true);
    setResult(null);
    const r = await api<RecorderGrant & { message?: string }>(`/activities/${id}/recorders/${encodeURIComponent(accountRef)}`, { method }).catch(() => null);
    setBusy(false);
    if (!r?.ok) setResult({ tone: "no", title: r?.data?.message ?? "ทำรายการไม่สำเร็จ กรุณาลองใหม่" });
    return r?.ok ? r : null;
  }

  async function grant(e: React.FormEvent) {
    e.preventDefault();
    const accountRef = ref.trim();
    if (!accountRef) return setResult({ tone: "no", title: "กรุณากรอกรหัสนักศึกษาหรือรหัสบุคลากร" });
    const r = await change("PUT", accountRef);
    if (!r) return;
    setGrants((list) => [...(list ?? []).filter((g) => g.accountRef !== r.data.accountRef), r.data]);
    setResult({ tone: "ok", title: `มอบสิทธิ์ให้ ${r.data.displayName} (${r.data.accountRef}) แล้ว` });
    setRef("");
  }

  async function revoke(g: RecorderGrant) {
    if (!(await change("DELETE", g.accountRef))) return;
    setGrants((list) => list!.filter((x) => x.accountRef !== g.accountRef));
    setResult({ tone: "ok", title: `ถอนสิทธิ์ของ ${g.displayName} แล้ว ข้อมูลที่บันทึกไว้ยังอยู่` });
  }

  return (
    <>
      <nav aria-label="breadcrumb" className="mb-3 text-sm text-muted-foreground">
        <Link href="/organizer/activities" className="hover:underline">กิจกรรมของฉัน</Link> / ผู้บันทึก
      </nav>
      <PageTitle title="ผู้บันทึกการเข้าร่วม" sub={name} />
      {loadError ? <Alert tone="no" title={loadError} /> : grants === null ? <p className="text-muted-foreground">กำลังโหลด…</p> : (
        <div className="grid items-start gap-4 md:grid-cols-[2fr_1fr]">
          <Card className="p-5">
            <h2 className="mb-2 text-lg font-semibold">ผู้ที่ได้รับสิทธิ์ ({grants.length})</h2>
            {grants.length === 0 ? (
              <p className="py-6 text-center text-muted-foreground">ยังไม่ได้มอบสิทธิ์ให้ใคร คุณบันทึกการเข้าร่วมเองได้เสมอ</p>
            ) : (
              <ul>
                {grants.map((g) => (
                  <li key={g.accountRef} className="flex flex-wrap items-center justify-between gap-3 border-t py-3">
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="break-words font-medium">{g.displayName}</p>
                      <p className="text-sm text-muted-foreground">{g.accountRef} · มอบสิทธิ์เมื่อ {formatDateTime(g.grantedAt)}</p>
                    </div>
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => revoke(g)}>
                      ถอนสิทธิ์<span className="sr-only"> {g.displayName}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-5">
            <form onSubmit={grant} className="flex flex-col gap-4">
              <h2 className="text-lg font-semibold">มอบสิทธิ์</h2>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ref">รหัสนักศึกษา / รหัสบุคลากร</Label>
                <Input id="ref" value={ref} onChange={(e) => setRef(e.target.value)} autoComplete="off" aria-describedby="ref-hint" />
                <p id="ref-hint" className="text-sm text-muted-foreground">
                  ผู้ได้รับสิทธิ์จะเห็นรายชื่อผู้ลงทะเบียน และบันทึกการเข้าร่วมกับชั่วโมงได้เฉพาะกิจกรรมนี้ นักศึกษาบันทึกรายการของตนเองไม่ได้
                </p>
              </div>
              <Button type="submit" disabled={busy}>มอบสิทธิ์</Button>
              <div aria-live="polite">{result && <Alert tone={result.tone} title={result.title} />}</div>
            </form>
          </Card>
        </div>
      )}
    </>
  );
}
