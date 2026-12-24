"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { PersonalDataSection } from "@/components/personal-data-section";
import { ReflectionStatus } from "@/components/reflection-status";
import { ReportSection } from "@/components/report-section";
import { TextAreaField } from "@/components/text-area-field";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, formatDateTime, type Activity, type ActivityOutcome, type ActivityTotals, type ApiError, type ReflectionAnswer, type ReflectionForm } from "@/lib/api";

type Data = { activity: Activity; totals: ActivityTotals; form: ReflectionForm | null; answers: ReflectionAnswer[] };

// SC-07: totals, answers, outcome and reports (P5-FR05.01, P5-FR05.04, P5-FR05.05, P5-FR06)
export default function SummaryPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    Promise.all([
      api<Activity>(`/activities/${id}`), api<ActivityTotals & ApiError>(`/activities/${id}/summary`),
      api<ReflectionForm>(`/activities/${id}/reflection`), api<ReflectionAnswer[]>(`/activities/${id}/reflection/answers`),
    ]).then(([a, totals, form, answers]) => {
      if (!a.ok || !totals.ok || !answers.ok || (!form.ok && form.status !== 404)) return setLoadError(totals.data?.message ?? "โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่");
      setData({ activity: a.data, totals: totals.data, form: form.ok ? form.data : null, answers: answers.data });
    }).catch(() => setLoadError("เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่"));
  }, [id]);

  return (
    <>
      <nav aria-label="breadcrumb" className="mb-3 text-sm text-muted-foreground">
        <Link href="/organizer/activities" className="hover:underline">กิจกรรมของฉัน</Link> / สรุปผล
      </nav>
      <PageTitle title="สรุปผลกิจกรรม" sub={data?.activity.name}>
        <Link href="/organizer/hours" className={buttonVariants({ variant: "outline" })}>สรุปชั่วโมงรายบุคคล</Link>
      </PageTitle>
      {loadError ? <Alert tone="no" title={loadError} /> : !data ? <p className="text-muted-foreground">กำลังโหลด…</p> : (
        <div className="flex flex-col gap-4">
          <Totals id={id} t={data.totals} />
          <Reflections id={id} form={data.form} answers={data.answers} />
          <OutcomeForm id={id} saved={data.totals.outcome} />
          <ReportSection activity={data.activity} />
          <PersonalDataSection activity={data.activity} />
        </div>
      )}
    </>
  );
}

function Stat({ label, value, unit, note }: { label: string; value: number | null; unit: string; note: string }) {
  return (
    <Card className="p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold">{value === null ? "—" : `${value} ${unit}`}</p>
      <p className="text-xs text-muted-foreground">{note}</p>
    </Card>
  );
}

function Totals({ id, t }: { id: string; t: ActivityTotals }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="ผู้ลงทะเบียน" value={t.registeredCount} unit="คน" note="ไม่นับซ้ำ" />
        <Stat label="ผู้เข้าร่วมจริง" value={t.attendedCount} unit="คน" note={t.attendedCount === null ? "ยังไม่มีการบันทึกการเข้าร่วม" : "เข้าร่วมอย่างน้อย 1 วัน"} />
        <Stat label="ผู้ตอบ Reflection" value={t.reflectionCount} unit="คน" note={t.reflectionCount === null ? "ยังไม่เปิดรับ" : "นับเฉพาะผู้เข้าร่วม"} />
        <Stat label="ชั่วโมงที่รวมยอดแล้ว" value={t.totalVerifiedHours} unit="ชม."
          note={!t.countsHours ? "กิจกรรมนี้ไม่นับชั่วโมง" : t.totalVerifiedHours === null ? "ยังไม่มีรายการที่ตรวจสอบแล้ว" : "เฉพาะรายการที่ตรวจสอบแล้ว"} />
      </div>
      {t.pendingCount > 0 && (
        <Alert tone="warn" title={`รอตรวจสอบ ${t.pendingCount} รายการ ยังไม่รวมในยอด`}>
          <Link href={`/organizer/attendance?activity=${id}`} className="underline">ไปบันทึกการเข้าร่วม</Link>
        </Alert>
      )}
    </>
  );
}

function Reflections({ id, form, answers }: { id: string; form: ReflectionForm | null; answers: ReflectionAnswer[] }) {
  return (
    <Card className="p-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">คำตอบ Reflection</h2>
          {form && <p className="text-sm text-muted-foreground">เปิดรับ {formatDateTime(form.opensAt)} – {formatDateTime(form.closesAt)}</p>}
        </div>
        <Link href={`/organizer/activities/${id}/reflection`} className={buttonVariants({ variant: form ? "outline" : "default", size: "sm" })}>
          {form ? "ดูหรือแก้คำถามและช่วงเปิดรับ" : "กำหนดคำถาม"}
        </Link>
      </div>
      {!form ? <p className="py-4 text-center text-muted-foreground">ยังไม่ได้กำหนดคำถาม</p>
        : answers.length === 0 ? <p className="py-4 text-center text-muted-foreground">ยังไม่มีผู้มีสิทธิ์ตอบ เพราะยังไม่มีใครถูกบันทึกว่าเข้าร่วม</p> : (
          <ul>
            {answers.map((a) => (
              <li key={a.studentRef} className="border-t py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span><b className="font-medium">{a.displayName}</b> <span className="text-muted-foreground">{a.studentRef}</span></span>
                  <ReflectionStatus status={a.status} />
                </div>
                {a.answers && (
                  <details className="mt-1">
                    <summary className="cursor-pointer py-1 underline">ดูคำตอบ<span className="sr-only">ของ {a.displayName}</span></summary>
                    <dl className="mt-1 flex flex-col gap-2">
                      {form.questions.map((q, i) => (
                        <div key={i}><dt className="text-muted-foreground">{i + 1}. {q}</dt><dd className="whitespace-pre-wrap break-words">{a.answers![i]}</dd></div>
                      ))}
                    </dl>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
    </Card>
  );
}

function OutcomeForm({ id, saved }: { id: string; saved: ActivityOutcome | null }) {
  const [form, setForm] = useState({ reflectionSummary: saved?.reflectionSummary ?? "", result: saved?.result ?? "", improvement: saved?.improvement ?? "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{ tone: "ok" | "no"; title: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    const r = await api<ActivityOutcome & ApiError>(`/activities/${id}/outcome`, { method: "PUT", body: JSON.stringify(form) }).catch(() => null);
    setBusy(false);
    setErrors(r?.data?.errors ?? {});
    setResult(r?.ok ? { tone: "ok", title: "บันทึกสรุปผลแล้ว" } : { tone: "no", title: r?.data?.message ?? "บันทึกไม่สำเร็จ กรุณาลองใหม่" });
  }

  const field = (key: keyof typeof form) => ({
    id: key, value: form[key], error: errors[key], maxLength: 2000, disabled: busy, onChange: (v: string) => setForm((f) => ({ ...f, [key]: v })),
  });
  return (
    <Card className="p-5">
      <form onSubmit={save} className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">ข้อความสรุปของผู้จัด</h2>
        <TextAreaField {...field("reflectionSummary")} label="สรุป Reflection" hint="เขียนเป็นภาพรวม ห้ามระบุชื่อหรือรหัสผู้ตอบ ข้อความนี้จะใช้ในรายงาน" />
        <TextAreaField {...field("result")} label="ผลตามเป้าหมาย" required />
        <TextAreaField {...field("improvement")} label="ข้อเสนอปรับปรุง" />
        <Button type="submit" disabled={busy} className="self-start">{busy ? "กำลังบันทึก…" : "บันทึกสรุปผล"}</Button>
        <div aria-live="polite">{result && <Alert tone={result.tone} title={result.title} />}</div>
      </form>
    </Card>
  );
}
