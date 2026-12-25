"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { TextAreaField } from "@/components/text-area-field";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, type Activity, type ApiError, type ReflectionAnswer, type ReflectionForm } from "@/lib/api";

// <input type="datetime-local"> has no zone; the page always shows and sends Bangkok time
const toInput = (iso: string) => new Date(iso).toLocaleString("sv-SE", { timeZone: "Asia/Bangkok" }).slice(0, 16).replace(" ", "T");
const toIso = (local: string) => (local ? `${local}:00+07:00` : "");

// SC-09: 3 questions and the answer window (P5-FR04.01, P5-FR04.02)
export default function ReflectionSetupPage() {
  const { id } = useParams<{ id: string }>();
  const [activity, setActivity] = useState<Activity | null>(null);
  const [loadError, setLoadError] = useState("");
  const [questions, setQuestions] = useState(["", "", ""]);
  const [window, setWindow] = useState({ opensAt: "", closesAt: "" });
  const [locked, setLocked] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{ tone: "ok" | "no"; title: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([
      api<Activity & ApiError>(`/activities/${id}`),
      api<ReflectionForm & ApiError>(`/activities/${id}/reflection`),
      api<ReflectionAnswer[]>(`/activities/${id}/reflection/answers`),
    ]).then(([a, form, answers]) => {
      // 404 here = no questions yet, which is where the organizer starts
      const failed = !a.ok ? a : !form.ok && form.status !== 404 ? form : null;
      if (failed) return setLoadError(failed.data?.message ?? "โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่");
      if (form.ok) {
        setQuestions(form.data.questions);
        setWindow({ opensAt: toInput(form.data.opensAt), closesAt: toInput(form.data.closesAt) });
      } else {
        const end = a.data.days.at(-1)!; // suggested: from the end of the activity, for 7 days
        const close = new Date(new Date(`${end.day}T00:00:00Z`).getTime() + 7 * 86_400_000).toISOString().slice(0, 10);
        setWindow({ opensAt: `${end.day}T${end.endsAt}`, closesAt: `${close}T23:59` });
      }
      setLocked(answers.ok && answers.data.some((x) => x.status === "submitted"));
      setActivity(a.data);
    }).catch(() => setLoadError("เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่"));
  }, [id]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    const body = JSON.stringify({ questions, opensAt: toIso(window.opensAt), closesAt: toIso(window.closesAt) });
    const r = await api<ReflectionForm & ApiError>(`/activities/${id}/reflection`, { method: "PUT", body }).catch(() => null);
    setBusy(false);
    setErrors(r?.data?.errors ?? {});
    setResult(r?.ok ? { tone: "ok", title: r.data.open ? "บันทึกแล้ว ตอนนี้เปิดรับคำตอบอยู่" : "บันทึกแล้ว" }
      : { tone: "no", title: r?.data?.message ?? "บันทึกไม่สำเร็จ กรุณาลองใหม่" });
  }

  const time = (key: "opensAt" | "closesAt", label: string) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={key}>{label}<span className="text-destructive" aria-hidden> *</span></Label>
      <Input id={key} type="datetime-local" required disabled={busy} value={window[key]} onChange={(e) => setWindow((w) => ({ ...w, [key]: e.target.value }))}
        aria-invalid={!!errors[key] || undefined} aria-describedby={errors[key] ? `${key}-err` : undefined} />
      {errors[key] && <p id={`${key}-err`} className="text-[13px] text-destructive">{errors[key]}</p>}
    </div>
  );

  return (
    <>
      <nav aria-label="breadcrumb" className="mb-3 text-sm text-muted-foreground">
        <Link href="/organizer/activities" className="hover:underline">กิจกรรมของฉัน</Link> / <Link href={`/organizer/activities/${id}/summary`} className="hover:underline">สรุปผล</Link> / คำถาม Reflection
      </nav>
      <PageTitle title="คำถาม Reflection" sub={activity?.name} />
      {loadError ? <Alert tone="no" title={loadError} /> : !activity ? <p className="text-muted-foreground">กำลังโหลด…</p> : (
        <Card className="max-w-[760px] p-5">
          <form onSubmit={save} className="flex flex-col gap-4">
            {locked && <Alert tone="warn" title="แก้คำถามไม่ได้ เพราะมีนักศึกษาตอบแล้ว">ยังปรับช่วงเปิดรับได้</Alert>}
            {questions.map((q, i) => (
              <TextAreaField key={i} id={`question-${i}`} label={`คำถามข้อ ${i + 1}`} required maxLength={500} readOnly={locked} disabled={busy}
                error={errors[`questions.${i}`]} value={q} onChange={(v) => setQuestions((list) => list.map((x, j) => (j === i ? v : x)))} />
            ))}
            <div className="grid gap-4 sm:grid-cols-2">
              {time("opensAt", "เปิดรับคำตอบ")}
              {time("closesAt", "ปิดรับคำตอบ")}
            </div>
            <p className="text-sm text-muted-foreground">เวลาไทย เปิดรับได้ตั้งแต่กิจกรรมวันสุดท้ายจบ ผู้ตอบคือนักศึกษาที่ถูกบันทึกว่าเข้าร่วมอย่างน้อย 1 วัน</p>
            <div className="flex flex-wrap justify-between gap-3 border-t pt-4">
              <Link href={`/organizer/activities/${id}/summary`} className={buttonVariants({ variant: "outline" })}>กลับ</Link>
              <Button type="submit" disabled={busy}>{busy ? "กำลังบันทึก…" : "บันทึก"}</Button>
            </div>
            <div aria-live="polite">{result && <Alert tone={result.tone} title={result.title} />}</div>
          </form>
        </Card>
      )}
    </>
  );
}
