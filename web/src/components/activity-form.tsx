"use client";

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FileButton } from "@/components/ui/file-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { selectClass, textareaClass } from "@/lib/utils";
import { api, type Activity, type ActivityDay, type ApiError, type Outcome, type Reference } from "@/lib/api";

type Form = {
  name: string; goal: string; description: string; activityType: string; location: string;
  needsApproval: boolean; approvalRef: string; unitActivityCode: string;
  countsHours: boolean; hoursCriteriaSource: string; capacity: string; registrationOpen: boolean;
  days: { key: number; day: string; startsAt: string; endsAt: string; maxHours: string }[];
  plos: string[]; courseCode: string; clos: string[];
};

const POSTER_MAX_MB = 5; // same as POSTER_MAX_MB in the API, which decides
let lastKey = 0;
const newDay = () => ({ key: ++lastKey, day: "", startsAt: "09:00", endsAt: "16:00", maxHours: "" });

const EMPTY: Form = {
  name: "", goal: "", description: "", activityType: "", location: "", needsApproval: true, approvalRef: "", unitActivityCode: "",
  countsHours: true, hoursCriteriaSource: "ประกาศ มทร.ล้านนา เรื่อง การออกใบรับรองเข้าร่วมกิจกรรมเสริมหลักสูตร พ.ศ. 2567 ข้อ 8",
  capacity: "", registrationOpen: false, days: [newDay()],
  plos: [], courseCode: "", clos: [],
};

const LABELS: Record<string, string> = {
  name: "ชื่อกิจกรรม", goal: "เป้าหมาย", description: "คำอธิบายกิจกรรม", poster: "โปสเตอร์", posterAlt: "คำอธิบายภาพโปสเตอร์", activityType: "ประเภทกิจกรรม", location: "สถานที่",
  needsApproval: "การขออนุมัติ", approvalRef: "เลขอ้างอิงการอนุมัติ", unitActivityCode: "รหัสกิจกรรมของหน่วยงาน",
  hoursCriteriaSource: "แหล่งอ้างอิงเกณฑ์ชั่วโมง", countsHours: "การนับชั่วโมง", capacity: "จำนวนรับสูงสุด", days: "วันกิจกรรม", outcomes: "ผลลัพธ์การเรียนรู้",
};
const DAY_FIELDS: Record<string, string> = { day: "วันที่", startsAt: "เวลาเริ่ม", endsAt: "เวลาสิ้นสุด", maxHours: "ชั่วโมงสูงสุดต่อวัน" };
const fieldId = (key: string) => `f-${key.replaceAll(".", "-")}`;
const labelOf = (key: string) => {
  const m = key.match(/^days\.(\d+)\.(\w+)$/);
  return m ? `วันที่ ${Number(m[1]) + 1} · ${DAY_FIELDS[m[2]] ?? m[2]}` : LABELS[key] ?? key;
};

// Stepper (18 Dec redesign): every field stays mounted, only the current step shows, and nothing is saved before step 6
const STEPS = ["ข้อมูลกิจกรรม", "การอนุมัติ", "วันและชั่วโมง", "PLO/CLO", "การรับลงทะเบียน", "ตรวจทานและบันทึก"];
const stepOf = (key: string) =>
  /^(needsApproval|approvalRef|unitActivityCode)$/.test(key) ? 1
    : /^(days|countsHours|hoursCriteriaSource)/.test(key) ? 2
    : /^(outcomes|plos|clos|courseCode)/.test(key) ? 3
    : /^(capacity|registrationOpen)$/.test(key) ? 4 : 0;

const Req = () => <span className="text-destructive" aria-hidden> *</span>;

function fromActivity(a: Activity): Form {
  const clo = a.outcomes.filter((o) => o.kind === "CLO");
  return {
    name: a.name, goal: a.goal, description: a.description ?? "", activityType: a.activityType, location: a.location,
    needsApproval: a.needsApproval, approvalRef: a.approvalRef ?? "", unitActivityCode: a.unitActivityCode ?? "",
    countsHours: a.countsHours, hoursCriteriaSource: a.hoursCriteriaSource ?? EMPTY.hoursCriteriaSource,
    capacity: a.capacity?.toString() ?? "", registrationOpen: a.registrationOpen,
    days: a.days.map((d: ActivityDay) => ({ ...d, key: ++lastKey, maxHours: d.maxHours?.toString() ?? "" })),
    plos: a.outcomes.filter((o) => o.kind === "PLO").map((o) => o.code),
    courseCode: clo[0]?.courseCode ?? "", clos: clo.map((o) => o.code),
  };
}

// cacheComponents keeps a page's state after the user leaves it. Without a new key the form comes back filled in,
// still tied to the activity it saved, and the next save overwrites that activity.
export function ActivityForm({ id }: { id?: string }) {
  const [visit, setVisit] = useState(0);
  useLayoutEffect(() => () => setVisit((v) => v + 1), []);
  return <ActivityFields key={visit} id={id} />;
}

function ActivityFields({ id }: { id?: string }) {
  const router = useRouter();
  const [form, setForm] = useState<Form | null>(id ? null : EMPTY);
  const [initialOpen, setInitialOpen] = useState(false);
  const [refData, setRefData] = useState<Reference | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [summary, setSummary] = useState("");
  const [savedId, setSavedId] = useState(id); // set once a new activity is created, so a retry updates it instead of creating another
  const [chosen, setChosen] = useState<Outcome[]>([]); // what this activity already has, perhaps from an older version (P5-FR01.03)
  const [posterAlt, setPosterAlt] = useState<string | null>(null); // of the saved poster; null = no poster
  const [newPoster, setNewPoster] = useState<{ file: File; url: string; alt: string } | null>(null);
  const [removePoster, setRemovePoster] = useState(false);
  const [posterRejected, setPosterRejected] = useState("");
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState(0);
  const summaryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api<Reference>("/reference").then((r) => { if (!r.ok) throw new Error(); setRefData(r.data); })
      .catch(() => setSummary("โหลดประเภทกิจกรรมและ PLO/CLO ไม่สำเร็จ กรุณารีเฟรชหน้านี้"));
    if (id) api<Activity>(`/activities/${id}`).then((r) => {
      if (!r.ok) return setSummary("ไม่พบกิจกรรม");
      setForm(fromActivity(r.data));
      setInitialOpen(r.data.registrationOpen);
      setChosen(r.data.outcomes);
      setPosterAlt(r.data.posterAlt);
    }).catch(() => setSummary("โหลดกิจกรรมไม่สำเร็จ กรุณารีเฟรชหน้านี้"));
  }, [id]);

  if (!form) return <p className="text-muted-foreground">{summary || "กำลังโหลด…"}</p>;
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });
  const setDay = (i: number, patch: Partial<Form["days"][number]>) =>
    set({ days: form.days.map((d, j) => (j === i ? { ...d, ...patch } : d)) });
  const toggleIn = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const err = (key: string) => ({
    id: fieldId(key), "aria-invalid": !!errors[key] || undefined,
    "aria-describedby": errors[key] ? `${fieldId(key)}-err` : undefined,
  });
  const errorText = (k: string) =>
    errors[k] ? <p id={`${fieldId(k)}-err`} className="text-[13px] text-destructive">{errors[k]}</p> : null;

  function go(n: number) {
    setStep(n);
    setTimeout(() => document.getElementById("step-title")?.focus());
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (step < STEPS.length - 1) return go(step + 1); // Enter inside a field moves on, it does not save
    const f = form!;
    setErrors({});
    setSummary("");
    // A number box holding text such as "4e" reports "", which would be saved as "no limit"
    if ((document.getElementById(fieldId("capacity")) as HTMLInputElement).validity.badInput) {
      return fail("บันทึกไม่สำเร็จ: มี 1 ช่องต้องแก้ไข", { capacity: "ต้องเป็นตัวเลข หรือเว้นว่างเมื่อไม่จำกัด" });
    }
    if (newPoster && !newPoster.alt.trim()) return fail("บันทึกไม่สำเร็จ: มี 1 ช่องต้องแก้ไข", { posterAlt: "กรุณาอธิบายภาพ" });
    setSaving(true);
    const body = {
      name: f.name, goal: f.goal, description: f.description, activityType: f.activityType, location: f.location,
      needsApproval: f.needsApproval, approvalRef: f.approvalRef, unitActivityCode: f.unitActivityCode,
      countsHours: f.countsHours, hoursCriteriaSource: f.hoursCriteriaSource,
      capacity: f.capacity.trim() === "" ? null : Number(f.capacity),
      days: f.days.map(({ day, startsAt, endsAt, maxHours }) => ({ day, startsAt, endsAt, maxHours: f.countsHours ? Number(maxHours) : null })),
      outcomes: [
        ...f.plos.map((code) => ({ kind: "PLO", code })),
        ...f.clos.map((code) => ({ kind: "CLO", code, courseCode: f.courseCode })),
      ],
    };
    try {
      const r = await api<{ id: number; message?: string; errors?: Record<string, string> }>(
        savedId ? `/activities/${savedId}` : "/activities", { method: savedId ? "PUT" : "POST", body: JSON.stringify(body) });
      if (!r.ok) return fail(r.data?.message ?? "บันทึกไม่สำเร็จ", r.data?.errors);
      setSavedId(String(r.data.id));
      if (f.registrationOpen !== initialOpen) {
        const p = await api(`/activities/${r.data.id}/registration`, { method: "PATCH", body: JSON.stringify({ open: f.registrationOpen }) });
        if (!p.ok) return fail("บันทึกกิจกรรมแล้ว แต่เปลี่ยนสถานะรับลงทะเบียนไม่สำเร็จ กรุณากดบันทึกอีกครั้ง");
        setInitialOpen(f.registrationOpen);
      }
      if (newPoster || (removePoster && posterAlt !== null)) {
        const poster = new FormData();
        if (newPoster) { poster.append("file", newPoster.file); poster.append("alt", newPoster.alt); }
        const p = await api<ApiError>(`/activities/${r.data.id}/poster`, newPoster ? { method: "PUT", body: poster } : { method: "DELETE" });
        if (!p.ok) return fail(`บันทึกกิจกรรมแล้ว แต่บันทึกโปสเตอร์ไม่สำเร็จ: ${p.data?.message ?? "กรุณากดบันทึกอีกครั้ง"}`, { poster: p.data?.errors?.file ?? p.data?.errors?.alt ?? p.data?.message ?? "บันทึกไม่สำเร็จ" });
      }
      router.push("/organizer/activities");
    } catch {
      fail("เชื่อมต่อระบบไม่ได้ กรุณาลองบันทึกอีกครั้ง");
    } finally {
      setSaving(false);
    }
  }

  function fail(message: string, fields: Record<string, string> = {}) {
    setErrors(fields);
    const first = Object.keys(fields)[0];
    if (first) setStep(stepOf(first));
    setSummary(message);
    setTimeout(() => summaryRef.current?.focus());
  }

  function choosePoster(file: File | null) {
    if (newPoster) URL.revokeObjectURL(newPoster.url);
    // the API checks the content too; this only catches the obvious cases before the user moves on
    const why = !file ? "" : !/\.(jpe?g|png)$/i.test(file.name) ? "รองรับเฉพาะไฟล์ .jpg, .jpeg หรือ .png" : file.size > POSTER_MAX_MB * 1024 * 1024 ? `ภาพต้องไม่เกิน ${POSTER_MAX_MB} MB` : "";
    setNewPoster(file && !why ? { file, url: URL.createObjectURL(file), alt: newPoster?.alt ?? "" } : null);
    setPosterRejected(why);
    setErrors(({ poster: _, ...rest }) => (why ? { ...rest, poster: why } : rest));
  }

  // An outcome that left the reference data stays selectable on the activity that has it
  const oldItem = (o: Outcome) => ({ code: o.code, label: `(เลือกไว้เดิม รุ่น ${o.version})` });
  const plos = refData && [...refData.plos, ...chosen.filter((o) => o.kind === "PLO" && !refData.plos.some((p) => p.code === o.code)).map(oldItem)];
  const oldClos = chosen.filter((o) => o.kind === "CLO" && !refData?.courses.find((c) => c.code === o.courseCode)?.clos.some((c) => c.code === o.code));
  const oldCourses = [...new Set(oldClos.map((o) => o.courseCode!))].filter((code) => !refData?.courses.some((c) => c.code === code));
  const clos = [...(refData?.courses.find((c) => c.code === form.courseCode)?.clos ?? []), ...oldClos.filter((o) => o.courseCode === form.courseCode).map(oldItem)];
  const title = id ? "แก้ไขกิจกรรม" : "สร้างกิจกรรม";

  return (
    <div className="mx-auto max-w-[880px]">
      <nav aria-label="breadcrumb" className="mb-3 text-sm text-muted-foreground">
        <Link href="/organizer/activities" className="hover:underline">กิจกรรมของฉัน</Link> / {title}
      </nav>
      <PageTitle title={title} sub="ช่องที่มี * ต้องกรอก" />

      {summary && (
        <div ref={summaryRef} tabIndex={-1} className="mb-4 focus:outline-none">
          <Alert tone="no" title={summary}>
            <ul className="list-inside list-disc">
              {Object.keys(errors).map((k) => (
                <li key={k}>
                  <a href={`#${fieldId(k)}`} className="underline"
                    onClick={(e) => { e.preventDefault(); setStep(stepOf(k)); setTimeout(() => document.getElementById(fieldId(k))?.focus()); }}>
                    {labelOf(k)}
                  </a>
                </li>
              ))}
            </ul>
          </Alert>
        </div>
      )}

      <ol className="mb-4 grid grid-cols-6 gap-1" aria-label="ขั้นตอน">
        {STEPS.map((t, i) => {
          const bad = Object.keys(errors).some((k) => stepOf(k) === i);
          return (
            <li key={t}>
              <button type="button" onClick={() => go(i)} aria-current={i === step ? "step" : undefined}
                className="group flex w-full flex-col items-center gap-1 rounded-xl py-1 text-center text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className={`grid size-8 place-items-center rounded-full text-sm font-semibold transition-colors duration-150 ${
                  bad ? "bg-destructive text-white" : i === step ? "bg-primary text-white ring-4 ring-accent" : i < step ? "bg-primary/85 text-white" : "bg-card text-muted-foreground ring-1 ring-input"}`}>
                  {bad ? "!" : i < step ? "✓" : i + 1}
                </span>
                <span className={`hidden sm:block ${i === step ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{t}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <h2 id="step-title" tabIndex={-1} className="mb-3 text-lg font-semibold focus:outline-none">ขั้นที่ {step + 1} จาก {STEPS.length} · {STEPS[step]}</h2>

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <div className={step === 0 ? "contents" : "hidden"}>
        <Card className="flex flex-col gap-4 p-5">
          <fieldset className="contents">
            <legend className="text-lg font-semibold">ข้อมูลกิจกรรม</legend>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={fieldId("name")}>ชื่อกิจกรรม<Req /></Label>
              <Input {...err("name")} value={form.name} onChange={(e) => set({ name: e.target.value })} required />
              {errorText("name")}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={fieldId("goal")}>เป้าหมาย<Req /></Label>
              <textarea {...err("goal")} className={textareaClass} value={form.goal} onChange={(e) => set({ goal: e.target.value })} required />
              {errorText("goal")}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={fieldId("description")}>คำอธิบายกิจกรรม (ไม่บังคับ)</Label>
              <textarea {...err("description")} className={textareaClass} maxLength={5000} value={form.description} onChange={(e) => set({ description: e.target.value })} />
              {errorText("description")}
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={fieldId("activityType")}>ประเภทกิจกรรม<Req /></Label>
                <select {...err("activityType")} className={selectClass} value={form.activityType} onChange={(e) => set({ activityType: e.target.value })} required>
                  <option value="">เลือกประเภท</option>
                  {refData?.activityTypes.map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}
                </select>
                {errorText("activityType")}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={fieldId("location")}>สถานที่<Req /></Label>
                <Input {...err("location")} value={form.location} onChange={(e) => set({ location: e.target.value })} required />
                {errorText("location")}
              </div>
            </div>
          </fieldset>
        </Card>

        <Card className="p-5">
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-lg font-semibold">โปสเตอร์ (ไม่บังคับ)</legend>
            {/* eslint-disable @next/next/no-img-element -- a private image and a local preview, the optimizer cannot fetch either */}
            {newPoster ? <img src={newPoster.url} alt="ตัวอย่างโปสเตอร์ที่เลือก" className="max-h-64 self-start rounded-lg border" />
              : posterAlt !== null && !removePoster && <img src={`/api/v1/activities/${id}/poster`} alt={posterAlt} className="max-h-64 self-start rounded-lg border" />}
            {/* eslint-enable @next/next/no-img-element */}
            <div className="flex flex-wrap items-center gap-2">
              <FileButton id={fieldId("poster")} accept=".jpg,.jpeg,.png" disabled={saving} describedBy="poster-hint" onChoose={choosePoster}>{newPoster || posterAlt !== null ? "เปลี่ยนภาพ" : "เลือกภาพ"}</FileButton>
              {newPoster && <Button type="button" variant="ghost" onClick={() => choosePoster(null)}>ยกเลิกภาพที่เลือก</Button>}
              {!newPoster && posterAlt !== null && (
                <Button type="button" variant="ghost" onClick={() => setRemovePoster(!removePoster)}>{removePoster ? "ไม่ลบโปสเตอร์" : "ลบโปสเตอร์"}</Button>
              )}
            </div>
            <p id="poster-hint" className="text-sm text-muted-foreground">รองรับไฟล์ .jpg, .jpeg หรือ .png ไม่เกิน {POSTER_MAX_MB} MB จำนวน 1 ภาพ{removePoster && !newPoster && " · ภาพเดิมจะถูกลบเมื่อกดบันทึกกิจกรรม"}</p>
            {errorText("poster")}
            {newPoster && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={fieldId("posterAlt")}>คำอธิบายภาพโปสเตอร์<Req /></Label>
                <Input {...err("posterAlt")} maxLength={250} placeholder="บอกข้อความสำคัญบนภาพ สำหรับผู้ที่มองไม่เห็นภาพ" value={newPoster.alt} onChange={(e) => setNewPoster({ ...newPoster, alt: e.target.value })} />
                {errorText("posterAlt")}
              </div>
            )}
          </fieldset>
        </Card>

        </div>
        <div className={step === 1 ? "contents" : "hidden"}>
        <Card className="flex flex-col gap-4 p-5">
          <fieldset className="flex flex-col gap-4">
            <legend className="mb-2 text-lg font-semibold">การอนุมัติ</legend>
            <div role="radiogroup" aria-label="กิจกรรมนี้ต้องขออนุมัติหรือไม่" className="flex flex-wrap gap-6 text-sm">
              <label className="flex items-center gap-2"><input type="radio" name="approval" checked={form.needsApproval} onChange={() => set({ needsApproval: true })} /> ต้องขออนุมัติ</label>
              <label className="flex items-center gap-2"><input type="radio" name="approval" checked={!form.needsApproval} onChange={() => set({ needsApproval: false })} /> ไม่ต้องขออนุมัติ</label>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={fieldId("approvalRef")}>เลขอ้างอิงการอนุมัติ{form.needsApproval && <Req />}</Label>
                <Input {...err("approvalRef")} value={form.approvalRef} onChange={(e) => set({ approvalRef: e.target.value })} />
                {errorText("approvalRef")}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={fieldId("unitActivityCode")}>รหัสกิจกรรมของหน่วยงาน{form.needsApproval && <Req />}</Label>
                <Input {...err("unitActivityCode")} value={form.unitActivityCode} onChange={(e) => set({ unitActivityCode: e.target.value })} />
                {errorText("unitActivityCode")}
              </div>
            </div>
            <p className="text-sm text-muted-foreground">ถ้าเลือก “ไม่ต้องขออนุมัติ” สองช่องนี้เว้นว่างได้</p>
          </fieldset>
        </Card>

        </div>
        <div className={step === 2 ? "contents" : "hidden"}>
        <Card className="flex flex-col gap-4 p-5">
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-lg font-semibold">วันกิจกรรมและชั่วโมง</legend>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" {...err("countsHours")} checked={form.countsHours} onChange={(e) => set({ countsHours: e.target.checked })} /> กิจกรรมนี้นับชั่วโมง
            </label>
            {errorText("countsHours")}
            <p className="text-sm text-muted-foreground">ไม่เลือก = ไม่นับชั่วโมง ระบบยังเก็บข้อมูลกิจกรรมและการเข้าร่วมตามปกติ</p>
            {errorText("days")}
            <table className="responsive-table w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr><th className="py-1 font-medium">วันกิจกรรม</th><th className="font-medium">วันที่</th><th className="font-medium">เวลาเริ่ม</th>
                  <th className="font-medium">เวลาสิ้นสุด</th>{form.countsHours && <th className="font-medium">ชั่วโมงสูงสุด/วัน (1–9)<Req /></th>}<th><span className="sr-only">ลบ</span></th></tr>
              </thead>
              <tbody>
                {form.days.map((d, i) => (
                  <tr key={d.key} className="align-top">
                    <td className="py-2" data-label="วันกิจกรรม">วันที่ {i + 1}</td>
                    <td className="pr-2" data-label="วันที่">
                      <Input type="date" {...err(`days.${i}.day`)} aria-label={`วันที่ ${i + 1} · วันที่`} value={d.day} onChange={(e) => setDay(i, { day: e.target.value })} />
                      {errorText(`days.${i}.day`)}
                    </td>
                    <td className="pr-2" data-label="เวลาเริ่ม">
                      <Input type="time" {...err(`days.${i}.startsAt`)} aria-label={`วันที่ ${i + 1} · เวลาเริ่ม`} value={d.startsAt} onChange={(e) => setDay(i, { startsAt: e.target.value })} />
                      {errorText(`days.${i}.startsAt`)}
                    </td>
                    <td className="pr-2" data-label="เวลาสิ้นสุด">
                      <Input type="time" {...err(`days.${i}.endsAt`)} aria-label={`วันที่ ${i + 1} · เวลาสิ้นสุด`} value={d.endsAt} onChange={(e) => setDay(i, { endsAt: e.target.value })} />
                      {errorText(`days.${i}.endsAt`)}
                    </td>
                    {form.countsHours && (
                      <td className="pr-2" data-label="ชั่วโมงสูงสุด/วัน">
                        <Input type="number" inputMode="numeric" min={1} max={9} step={1} {...err(`days.${i}.maxHours`)}
                          aria-label={`วันที่ ${i + 1} · ชั่วโมงสูงสุดต่อวัน`} value={d.maxHours} onChange={(e) => setDay(i, { maxHours: e.target.value })} />
                        {errorText(`days.${i}.maxHours`)}
                      </td>
                    )}
                    <td>
                      <Button type="button" variant="ghost" size="sm" disabled={form.days.length === 1}
                        onClick={() => set({ days: form.days.filter((_, j) => j !== i) })}>
                        ลบ<span className="sr-only"> วันที่ {i + 1}</span>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div>
              <Button type="button" variant="outline" size="sm"
                onClick={() => set({ days: [...form.days, newDay()] })}>
                + เพิ่มวันกิจกรรม
              </Button>
            </div>
            {form.countsHours && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={fieldId("hoursCriteriaSource")}>แหล่งอ้างอิงเกณฑ์ชั่วโมง<Req /></Label>
                <Input {...err("hoursCriteriaSource")} value={form.hoursCriteriaSource} onChange={(e) => set({ hoursCriteriaSource: e.target.value })} />
                {errorText("hoursCriteriaSource")}
              </div>
            )}
          </fieldset>
        </Card>

        </div>
        <div className={step === 3 ? "contents" : "hidden"}>
        <Card className="flex flex-col gap-3 p-5">
          <fieldset className="flex flex-col gap-3" id={fieldId("outcomes")} tabIndex={-1}>
            <legend className="mb-2 text-lg font-semibold">ผลลัพธ์การเรียนรู้ (PLO/CLO)</legend>
            <p className="text-sm text-muted-foreground">ข้อมูลอ้างอิงกลาง IF01 · รุ่น {refData?.version ?? "—"} (ระบบเก็บรหัสและรุ่นที่เลือก)</p>
            {errorText("outcomes")}
            <div className="flex flex-col gap-2 text-sm">
              {plos?.map((p) => (
                <label key={p.code} className="flex items-center gap-2">
                  <input type="checkbox" checked={form.plos.includes(p.code)} onChange={() => set({ plos: toggleIn(form.plos, p.code) })} />
                  <span><b>{p.code}</b> {p.label}</span>
                </label>
              ))}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="f-course">รายวิชา (สำหรับเลือก CLO)</Label>
              <select id="f-course" className={selectClass} value={form.courseCode} onChange={(e) => set({ courseCode: e.target.value, clos: [] })}>
                <option value="">ไม่เลือก CLO</option>
                {refData?.courses.map((c) => <option key={c.code} value={c.code}>{c.code} {c.label}</option>)}
                {oldCourses.map((code) => <option key={code} value={code}>{code} (เลือกไว้เดิม)</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-2 text-sm">
              {clos.map((c) => (
                <label key={c.code} className="flex items-center gap-2">
                  <input type="checkbox" checked={form.clos.includes(c.code)} onChange={() => set({ clos: toggleIn(form.clos, c.code) })} />
                  <span><b>{c.code}</b> {c.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </Card>

        </div>
        <div className={step === 4 ? "contents" : "hidden"}>
        <Card className="flex flex-col gap-3 p-5">
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-lg font-semibold">การรับลงทะเบียน</legend>
            <div className="flex flex-col gap-1.5 md:max-w-xs">
              <Label htmlFor={fieldId("capacity")}>จำนวนรับสูงสุด (คน)</Label>
              <Input type="number" inputMode="numeric" min={1} step={1} {...err("capacity")} value={form.capacity} onChange={(e) => set({ capacity: e.target.value })} />
              <p className="text-sm text-muted-foreground">จำนวนเต็มตั้งแต่ 1 ขึ้นไป · เว้นว่าง = ไม่จำกัด</p>
              {errorText("capacity")}
            </div>
            <div className="flex items-center gap-3 text-sm">
              <span>สถานะรับลงทะเบียน</span>
              <Switch checked={form.registrationOpen} onChange={(v) => set({ registrationOpen: v })} label="สถานะรับลงทะเบียน" />
            </div>
            <p className="text-sm text-muted-foreground">เปิดให้นักศึกษาทุกชั้นปีลงทะเบียน</p>
          </fieldset>
        </Card>

        </div>
        <div className={step === 5 ? "contents" : "hidden"}>
        {posterRejected && !newPoster && (
          <Alert tone="warn" title={`ภาพโปสเตอร์ที่เลือกไม่ได้ถูกแนบ (${posterRejected})`}>
            {posterAlt !== null && !removePoster ? "กิจกรรมจะใช้ภาพเดิม" : "กิจกรรมจะบันทึกโดยไม่มีโปสเตอร์"} หากต้องการเปลี่ยนภาพ <button type="button" className="font-semibold underline" onClick={() => go(0)}>กลับไปขั้นที่ 1</button>
          </Alert>
        )}
        <Review form={form} refData={refData} hasPoster={!!newPoster || (posterAlt !== null && !removePoster)} />
        <Card className="p-5 text-sm text-muted-foreground">
          หลังบันทึกแล้ว กำหนดคำถาม Reflection ได้จากหน้า “สรุปผล” และมอบสิทธิ์ผู้บันทึกการเข้าร่วมได้จากปุ่ม “ผู้บันทึก” ในหน้ากิจกรรมของฉัน
        </Card>

        </div>

        <div className="flex flex-wrap items-center gap-2">
          {step > 0 ? <Button type="button" variant="outline" onClick={() => go(step - 1)}>ย้อนกลับ</Button>
            : <Link href="/organizer/activities" className={buttonVariants({ variant: "outline" })}>ยกเลิก</Link>}
          <p className="flex-1 text-center text-sm text-muted-foreground">ข้อมูลยังไม่บันทึกจนกว่าจะกด “บันทึกกิจกรรม” ในขั้นที่ 6</p>
          <Button type="submit" disabled={saving}>{step < STEPS.length - 1 ? `ถัดไป: ${STEPS[step + 1]}` : saving ? "กำลังบันทึก…" : "บันทึกกิจกรรม"}</Button>
        </div>
      </form>
    </div>
  );
}

function Review({ form, refData, hasPoster }: { form: Form; refData: Reference | null; hasPoster: boolean }) {
  const type = refData?.activityTypes.find((t) => t.code === form.activityType)?.label;
  const rows: [string, string][] = [
    ["ชื่อกิจกรรม", form.name || "—"], ["ประเภท", type ?? "—"], ["สถานที่", form.location || "—"], ["โปสเตอร์", hasPoster ? "มี" : "ไม่มี"],
    ["การขออนุมัติ", form.needsApproval ? `ต้องขอ · ${form.approvalRef || "ยังไม่ใส่เลขอ้างอิง"}` : "ไม่ต้องขอ"],
    ["วันกิจกรรม", `${form.days.length} วัน · ${form.countsHours ? "นับชั่วโมง" : "ไม่นับชั่วโมง"}`],
    ["PLO/CLO", `PLO ${form.plos.length} ข้อ · CLO ${form.clos.length} ข้อ`],
    ["การรับลงทะเบียน", `${form.capacity ? `รับ ${form.capacity} คน` : "ไม่จำกัดจำนวน"} · ${form.registrationOpen ? "เปิดรับ" : "ปิดรับ"}`],
  ];
  return (
    <Card className="p-5">
      <dl className="grid gap-x-6 sm:grid-cols-[180px_1fr]">
        {rows.map(([k, v]) => <div key={k} className="contents"><dt className="border-t py-2 text-sm text-muted-foreground">{k}</dt><dd className="border-t py-2 text-sm">{v}</dd></div>)}
      </dl>
    </Card>
  );
}
