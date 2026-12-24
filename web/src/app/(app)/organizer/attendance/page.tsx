"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { PageTitle, useAccount } from "@/components/app-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, formatDate, formatRange, type Activity, type ActivitySummary, type AttendanceRow, type AttendanceSheet } from "@/lib/api";
import { cn, eticketEnabled, selectClass } from "@/lib/utils";

type Draft = { attended: "" | "yes" | "no"; evidence: string; hours: string; reason: string; editing: boolean; errors: Record<string, string>; saving: boolean };

const draftOf = (r: AttendanceRow): Draft => ({
  attended: r.attended === null ? "" : r.attended ? "yes" : "no", evidence: r.evidence ?? "", hours: r.hours === null ? "" : String(r.hours),
  reason: "", editing: false, errors: {}, saving: false,
});

// Same checks as the API (FR03.02, FR03.07); the API stays the authority.
function check(d: Draft, sheet: AttendanceSheet) {
  const e: Record<string, string> = {};
  if (!d.evidence.trim()) e.evidence = "ต้องมีหลักฐาน";
  if (!d.attended) e.attended = "เลือกการเข้าร่วม";
  if (sheet.countsHours) {
    const h = Number(d.hours);
    if (d.hours === "" || !Number.isInteger(h) || h < 0 || h > sheet.maxHours!) e.hours = `ต้องเป็น 0 หรือ 1–${sheet.maxHours}`;
    else if (d.attended === "no" && h !== 0) e.hours = "ไม่เข้าร่วมต้องเป็น 0";
  }
  return e;
}

export default function AttendancePage() {
  const account = useAccount();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [mine, setMine] = useState<ActivitySummary[] | null>(null);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [sheet, setSheet] = useState<AttendanceSheet | null>(null);
  const [sheetError, setSheetError] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [q, setQ] = useState("");
  const [notice, setNotice] = useState<{ tone: "ok" | "no"; title: string } | null>(null);

  const activityId = params.get("activity") ?? (mine?.[0] ? String(mine[0].id) : "");
  const day = params.get("day") ?? activity?.days[0]?.day ?? "";
  const go = (next: Record<string, string>) => router.replace(`${pathname}?${new URLSearchParams(next)}`);

  useEffect(() => {
    api<ActivitySummary[]>("/activities?recording=1").then((r) => setMine(r.ok ? r.data : []));
  }, []);
  useEffect(() => {
    // Clear the old activity first so attendance is never saved against the wrong one
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setActivity(null);
    if (activityId) api<Activity>(`/activities/${activityId}`).then((r) => r.ok && setActivity(r.data));
  }, [activityId]);

  async function loadSheet() {
    const r = await api<AttendanceSheet & { message?: string }>(`/activities/${activityId}/attendance?day=${day}`);
    if (!r.ok) {
      setSheetError(r.data?.message ?? "โหลดใบบันทึกไม่สำเร็จ กรุณาลองใหม่");
      return setSheet(null);
    }
    setSheet(r.data);
    setDrafts(Object.fromEntries(r.data.rows.map((row) => [row.studentRef, draftOf(row)])));
  }
  useEffect(() => {
    // Same for the sheet: hide the old day until the new one loads
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSheet(null);
    setSheetError("");
    if (activity && day) loadSheet();
  }, [activity, day]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (ref: string, patch: Partial<Draft>) => setDrafts((all) => ({ ...all, [ref]: { ...all[ref], ...patch } }));

  async function save(row: AttendanceRow): Promise<boolean> {
    const d = drafts[row.studentRef];
    const errors = check(d, sheet!);
    if (d.editing && !d.reason.trim()) errors.reason = "กรุณาระบุเหตุผลก่อนบันทึกการแก้ไข";
    if (Object.keys(errors).length) { set(row.studentRef, { errors }); return false; }
    set(row.studentRef, { saving: true, errors: {} });
    const r = await api<{ message?: string; errors?: Record<string, string> }>(`/activities/${activityId}/attendance/${day}/${row.studentRef}`, {
      method: "PUT",
      body: JSON.stringify({ attended: d.attended === "yes", evidence: d.evidence, hours: sheet!.countsHours ? Number(d.hours) : 0, reason: d.reason }),
    });
    set(row.studentRef, { saving: false, errors: r.ok ? {} : r.data?.errors ?? { form: r.data?.message ?? "บันทึกไม่สำเร็จ" } });
    return r.ok;
  }

  async function saveOne(row: AttendanceRow) {
    if (await save(row)) {
      setNotice({ tone: "ok", title: `บันทึกและยืนยันแล้ว: ${row.displayName}` });
      loadSheet();
    }
  }

  const pending = sheet?.rows.filter((r) => r.status === "pending") ?? [];
  const ready = pending.filter((r) => r.studentRef !== account.ref && drafts[r.studentRef] && !Object.keys(check(drafts[r.studentRef], sheet!)).length);
  async function saveAllReady() {
    let n = 0;
    for (const r of ready) if (await save(r)) n++;
    setNotice({ tone: "ok", title: `บันทึกและยืนยันแล้ว ${n} แถว` });
    loadSheet();
  }

  const shown = useMemo(() => (sheet?.rows ?? []).filter((r) => !q || `${r.studentRef} ${r.displayName}`.includes(q.trim())), [sheet, q]);
  const dayIndex = activity?.days.findIndex((d) => d.day === day) ?? -1;

  if (mine === null) return <p className="text-muted-foreground">กำลังโหลด…</p>;
  if (mine.length === 0) return <Card className="p-8 text-center text-muted-foreground">ยังไม่มีกิจกรรมที่คุณรับผิดชอบหรือได้รับมอบสิทธิ์ให้บันทึก</Card>;

  return (
    <>
      <PageTitle title="บันทึกการเข้าร่วม" sub="ตรวจหลักฐานและบันทึกชั่วโมงของแต่ละวันในขั้นตอนเดียว · เฉพาะกิจกรรมที่คุณรับผิดชอบหรือได้รับมอบสิทธิ์" />
      <Card className="mb-4 flex flex-wrap items-end gap-4 p-4">
        <div className="flex min-w-64 flex-1 flex-col gap-1.5">
          <Label htmlFor="act">กิจกรรม</Label>
          <select id="act" className={selectClass} value={activityId} onChange={(e) => go({ activity: e.target.value })}>
            {mine.map((a) => <option key={a.id} value={a.id}>{a.name} ({formatRange(a.firstDay, a.lastDay)})</option>)}
          </select>
        </div>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">วันกิจกรรม</legend>
          <div className="flex flex-wrap overflow-hidden rounded-md border">
            {activity?.days.map((d, i) => (
              <button key={d.day} type="button" aria-pressed={d.day === day} onClick={() => go({ activity: activityId, day: d.day })}
                className={cn("h-10 px-4 text-sm", d.day === day ? "bg-primary text-primary-foreground" : "bg-card hover:bg-secondary")}>
                วันที่ {i + 1} · {formatDate(d.day)}
              </button>
            ))}
          </div>
        </fieldset>
        {activityId && (
          <span className="flex flex-wrap gap-2">
            <Link href={`/organizer/attendance/${activityId}/registrations`} className={buttonVariants({ variant: "outline" })}>รายชื่อผู้ลงทะเบียน</Link>
            <Link href={`/organizer/attendance/${activityId}/history`} className={buttonVariants({ variant: "outline" })}>ประวัติการแก้ไข</Link>
          </span>
        )}
        {eticketEnabled && activityId && day && (
          <Link href={`/organizer/attendance/scan?${new URLSearchParams({ activity: activityId, day })}`} className={buttonVariants()}>สแกน E-ticket</Link>
        )}
      </Card>

      {activity && !activity.countsHours && (
        <Alert tone="warn" title="กิจกรรมนี้ไม่นับชั่วโมง" className="mb-4">
          บันทึกเฉพาะหลักฐานและการเข้าร่วม ระบบเก็บเป็น 0 ชั่วโมง · เปลี่ยนเป็น “ตรวจสอบแล้ว” เมื่อมีหลักฐานและเลือกการเข้าร่วมแล้ว
        </Alert>
      )}

      {sheetError && <Alert tone="no" title={sheetError} />}
      {sheet && (
        <>
          <div className="mb-4 grid gap-4 sm:grid-cols-3">
            <Card className="p-4"><p className="text-sm text-muted-foreground">ผู้ลงทะเบียน</p><p className="text-3xl font-semibold">{sheet.rows.length}</p></Card>
            <Card className="p-4"><p className="text-sm text-muted-foreground">ตรวจสอบแล้ว (วันที่ {dayIndex + 1})</p><p className="text-3xl font-semibold">{sheet.rows.length - pending.length}</p></Card>
            <Card className="p-4"><p className="text-sm text-muted-foreground">รอตรวจสอบ (วันที่ {dayIndex + 1})</p><p className="text-3xl font-semibold">{pending.length}</p></Card>
          </div>

          <Card className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">
                วันที่ {dayIndex + 1} · {sheet.countsHours ? `ชั่วโมงที่บันทึกได้: 0 หรือ 1–${sheet.maxHours}` : "บันทึกการเข้าร่วม"}
              </h2>
              <Input aria-label="ค้นหารหัสหรือชื่อนักศึกษา" placeholder="ค้นหารหัสหรือชื่อนักศึกษา" className="max-w-xs" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div aria-live="polite" className="mb-2">{notice && <Alert tone={notice.tone} title={notice.title} />}</div>
            {sheet.rows.length === 0 ? <p className="py-6 text-center text-muted-foreground">ยังไม่มีผู้ลงทะเบียน</p> : (
              <table className="responsive-table w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr className="border-b">
                    <th className="py-2 font-medium">นักศึกษา</th><th className="font-medium">หลักฐานอ้างอิง</th><th className="font-medium">การเข้าร่วม</th>
                    {sheet.countsHours && <th className="font-medium">ชั่วโมง</th>}<th className="font-medium">สถานะ</th><th><span className="sr-only">ดำเนินการ</span></th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((row) => {
                    const d = drafts[row.studentRef];
                    if (!d) return null;
                    const own = row.studentRef === account.ref; // a recorder never fills their own row (P5-FR03.09)
                    const open = !own && (row.status === "pending" || d.editing);
                    const id = (f: string) => `${row.studentRef}-${f}`;
                    const errProps = (f: string) => d.errors[f] ? { "aria-invalid": true, "aria-describedby": id(`${f}-err`) } : {};
                    const Err = ({ f }: { f: string }) => d.errors[f] ? <p id={id(`${f}-err`)} className="mt-1 text-xs text-destructive">{d.errors[f]}</p> : null;
                    return [
                      <tr key={row.studentRef} className={cn("border-b align-top", d.editing && "bg-secondary/50")}>
                        <td className="py-2"><b>{row.displayName}</b><br /><span className="text-muted-foreground">{row.studentRef}</span></td>
                        <td data-label="หลักฐานอ้างอิง" className="py-2 pr-2">
                          {open ? <><Input aria-label={`หลักฐานอ้างอิง ${row.displayName}`} placeholder="เช่น ใบลงชื่อ หน้า 1 ลำดับ 4" value={d.evidence}
                            onChange={(e) => set(row.studentRef, { evidence: e.target.value })} {...errProps("evidence")} /><Err f="evidence" /></> : row.evidence ?? "—"}
                        </td>
                        <td data-label="การเข้าร่วม" className="py-2 pr-2">
                          {open ? <><select aria-label={`การเข้าร่วม ${row.displayName}`} className={selectClass} value={d.attended} {...errProps("attended")}
                            onChange={(e) => set(row.studentRef, { attended: e.target.value as Draft["attended"], ...(e.target.value === "no" ? { hours: "0" } : {}) })}>
                            <option value="">— เลือก —</option><option value="yes">เข้าร่วม</option><option value="no">ไม่เข้าร่วม</option>
                          </select><Err f="attended" /></> : row.attended === null ? "—" : row.attended ? (sheet.countsHours ? "เข้าร่วม" : "เข้าร่วม (ไม่นับชั่วโมง)") : "ไม่เข้าร่วม"}
                        </td>
                        {sheet.countsHours && (
                          <td data-label="ชั่วโมง" className="py-2 pr-2">
                            {open ? <><Input aria-label={`ชั่วโมง ${row.displayName}`} inputMode="numeric" className="w-20" value={d.hours}
                              onChange={(e) => set(row.studentRef, { hours: e.target.value })} {...errProps("hours")} /><Err f="hours" />
                              {d.editing && <p className="mt-1 text-xs text-muted-foreground">ค่าเดิม {row.hours}</p>}</> : row.hours ?? "—"}
                          </td>
                        )}
                        <td data-label="สถานะ" className="py-2">
                          {row.status === "verified" ? <Badge tone="ok">ตรวจสอบแล้ว</Badge> : <Badge tone="warn">รอตรวจสอบ</Badge>}
                          {row.source === "scan" && <Badge className="ml-1">สแกน</Badge>}
                        </td>
                        <td className="py-2">
                          {own ? <span className="text-muted-foreground">ให้ผู้จัดหรือผู้บันทึกคนอื่นบันทึกให้คุณ</span> : row.status === "pending" ? (
                            <Button size="sm" onClick={() => saveOne(row)} disabled={d.saving}>บันทึกและยืนยัน<span className="sr-only"> {row.displayName}</span></Button>
                          ) : d.editing ? <span className="text-muted-foreground">กำลังแก้ไข</span> : (
                            <Button size="sm" variant="outline" onClick={() => set(row.studentRef, { editing: true })}>แก้ไข<span className="sr-only"> {row.displayName}</span></Button>
                          )}
                          <Err f="form" />
                        </td>
                      </tr>,
                      d.editing && (
                        <tr key={`${row.studentRef}-edit`} className="border-b bg-secondary/50">
                          <td colSpan={6} className="p-3">
                            <Label htmlFor={id("reason")}>เหตุผลการแก้ไข <span className="text-destructive">*</span></Label>
                            <Input id={id("reason")} className="mt-1.5" placeholder="เช่น ใบลงชื่อระบุออกก่อนเวลา 14:00" value={d.reason}
                              onChange={(e) => set(row.studentRef, { reason: e.target.value })} {...errProps("reason")} />
                            <Err f="reason" />
                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs text-muted-foreground">ระบบเก็บค่าเดิม ค่าใหม่ เหตุผล ผู้ดำเนินการ และเวลา</p>
                              <span className="flex gap-2">
                                <Button size="sm" variant="outline" onClick={() => set(row.studentRef, { ...draftOf(row) })}>ยกเลิก</Button>
                                <Button size="sm" onClick={() => saveOne(row)} disabled={d.saving}>บันทึกการแก้ไข</Button>
                              </span>
                            </div>
                          </td>
                        </tr>
                      ),
                    ];
                  })}
                </tbody>
              </table>
            )}
            <div className="mt-4 flex justify-end">
              <Button onClick={saveAllReady} disabled={!ready.length}>บันทึกและยืนยันทุกแถวที่ครบ ({ready.length})</Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              นับเฉพาะแถวที่มีหลักฐาน{sheet.countsHours ? "และชั่วโมงถูกต้อง" : "และเลือกการเข้าร่วมแล้ว"} แถวที่ยังไม่ครบจะถูกข้ามและยังเป็น “รอตรวจสอบ” ·
              “บันทึกและยืนยัน” = บันทึกการเข้าร่วม หลักฐาน และชั่วโมง แล้วเปลี่ยนเป็น “ตรวจสอบแล้ว” ทันที
            </p>
          </Card>
        </>
      )}
    </>
  );
}
