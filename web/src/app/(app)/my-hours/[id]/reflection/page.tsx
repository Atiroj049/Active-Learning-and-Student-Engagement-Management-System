"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { ReflectionStatus } from "@/components/reflection-status";
import { TextAreaField } from "@/components/text-area-field";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, formatDateTime, type Activity, type ApiError, type ReflectionAnswer, type ReflectionForm } from "@/lib/api";

// SC-04: the student answers, or edits the answer until the window closes (P5-FR04.03 to P5-FR04.06)
export default function AnswerReflectionPage() {
  const { id } = useParams<{ id: string }>();
  const [name, setName] = useState("");
  const [form, setForm] = useState<ReflectionForm | null>(null);
  const [loadError, setLoadError] = useState("");
  const [answers, setAnswers] = useState(["", "", ""]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{ tone: "ok" | "no"; title: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Activity>(`/activities/${id}`).then((r) => r.ok && setName(r.data.name)).catch(() => {});
    api<ReflectionForm & ApiError>(`/activities/${id}/reflection`).then((r) => {
      if (!r.ok) return setLoadError(r.data?.message ?? "โหลดคำถามไม่สำเร็จ กรุณาลองใหม่");
      setForm(r.data);
      if (r.data.myAnswer?.answers) setAnswers(r.data.myAnswer.answers);
    }).catch(() => setLoadError("เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่"));
  }, [id]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    const r = await api<ReflectionAnswer & ApiError>(`/activities/${id}/reflection/answer`, { method: "PUT", body: JSON.stringify({ answers }) }).catch(() => null);
    setBusy(false);
    setErrors(r?.data?.errors ?? {});
    if (!r?.ok) return setResult({ tone: "no", title: r?.data?.message ?? "ส่งคำตอบไม่สำเร็จ คำตอบยังอยู่ในหน้านี้ กรุณาลองใหม่" });
    setForm((f) => ({ ...f!, myAnswer: r.data }));
    setAnswers(r.data.answers!);
    setResult({ tone: "ok", title: "บันทึกคำตอบแล้ว แก้ไขได้จนถึงเวลาปิดรับ" });
  }

  const mine = form?.myAnswer;
  const sent = mine?.status === "submitted";
  return (
    <>
      <nav aria-label="breadcrumb" className="mb-3 text-sm text-muted-foreground">
        <Link href="/my-hours" className="hover:underline">ประวัติชั่วโมงของฉัน</Link> / Reflection
      </nav>
      <PageTitle title={`Reflection: ${name}`} />
      {loadError ? <Alert tone="no" title={loadError} /> : !form ? <p className="text-muted-foreground">กำลังโหลด…</p>
        : !mine ? <Alert tone="warn" title="ยังตอบไม่ได้">ตอบได้เฉพาะผู้ที่ถูกบันทึกว่าเข้าร่วมกิจกรรมนี้ หากเข้าร่วมแล้ว กรุณาติดต่อผู้จัดกิจกรรม</Alert> : (
          <div className="max-w-[760px]">
            <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <ReflectionStatus status={mine.status} />
              <span>เปิดรับ {formatDateTime(form.opensAt)} – {formatDateTime(form.closesAt)}</span>
              {mine.updatedAt && <span>· บันทึกล่าสุด {formatDateTime(mine.updatedAt)}</span>}
            </div>
            {!form.open && <Alert tone="warn" className="mb-4" title={new Date(form.opensAt) > new Date() ? "ยังไม่ถึงเวลาเปิดรับ" : "ปิดรับแล้ว ส่งหรือแก้คำตอบไม่ได้"} />}
            {(form.open || sent) && (
              <Card className="p-5">
                <form onSubmit={send} className="flex flex-col gap-4">
                  {form.questions.map((q, i) => (
                    <TextAreaField key={i} id={`answer-${i}`} label={`${i + 1}. ${q}`} required maxLength={2000} readOnly={!form.open} disabled={busy}
                      error={errors[`answers.${i}`]} value={answers[i]} onChange={(v) => setAnswers((a) => a.map((x, j) => (j === i ? v : x)))} />
                  ))}
                  <div className="flex flex-wrap justify-between gap-3 border-t pt-4">
                    <Link href="/my-hours" className={buttonVariants({ variant: "outline" })}>กลับ</Link>
                    {form.open && <Button type="submit" disabled={busy}>{busy ? "กำลังบันทึก…" : sent ? "บันทึกการแก้ไข" : "ส่งคำตอบ"}</Button>}
                  </div>
                </form>
              </Card>
            )}
            <div aria-live="polite" className="mt-4">{result && <Alert tone={result.tone} title={result.title} />}</div>
          </div>
        )}
    </>
  );
}
