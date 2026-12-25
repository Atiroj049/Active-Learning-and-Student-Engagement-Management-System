"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { api, formatDateTime, formatSize, REPORT_STATUS, type Activity, type ApiError, type EvidenceFile, type Report } from "@/lib/api";

const MAX_FILES = 10; // DR-03
const TONE = { draft: "warn", certified: "ok", exported: "ok" } as const;
const small = buttonVariants({ variant: "outline", size: "sm" });

// The report part of SC-07 (P5-FR06, P5-CFR03). A version never changes after it is made (ADR-03).
export function ReportSection({ activity }: { activity: Activity }) {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [certifying, setCertifying] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: "ok" | "no"; title: string } | null>(null);
  const purged = activity.personalDataDeletedAt !== null;

  const load = () => api<Report[]>(`/activities/${activity.id}/reports`).then((r) => (r.ok ? setReports(r.data) : setResult({ tone: "no", title: "โหลดรายงานไม่สำเร็จ กรุณารีเฟรชหน้านี้" })))
    .catch(() => setResult({ tone: "no", title: "เชื่อมต่อระบบไม่ได้ กรุณารีเฟรชหน้านี้" }));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(path: string, body: object, done: string) {
    setBusy(true);
    setResult(null);
    const r = await api<ApiError>(path, { method: "POST", body: JSON.stringify(body) }).catch(() => null);
    await load();
    setBusy(false);
    setResult(r?.ok ? { tone: "ok", title: done } : { tone: "no", title: r?.data?.message ?? "ทำรายการไม่สำเร็จ กรุณาลองใหม่" });
    return !!r?.ok;
  }

  const send = (r: Report, delivery: "push" | "file") => act(`/reports/${r.id}/export`, { delivery }, `ส่งออกชุดหลักฐานของรุ่น ${r.version} แล้ว`);

  // A link cannot ask for ZIP: without this Accept header the API answers with the JSON pack
  async function downloadPack(r: Report) {
    setResult(null);
    const res = await fetch(`/api/v1/exports/activity_evidence/${encodeURIComponent(r.pack!.batchId)}`, { headers: { Accept: "application/zip" } }).catch(() => null);
    if (!res?.ok) return setResult({ tone: "no", title: "ดาวน์โหลดชุดหลักฐานไม่สำเร็จ กรุณาลองใหม่" });
    const url = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement("a"), { href: url, download: `${r.pack!.batchId}.zip` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return (
    <Card className="p-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">รายงานกิจกรรม</h2>
          <p className="text-sm text-muted-foreground">แต่ละรุ่นเก็บข้อมูล ณ เวลาที่จัดทำ เมื่อข้อมูลเปลี่ยนให้จัดทำรุ่นใหม่</p>
        </div>
        {!purged && <Button size="sm" onClick={() => setCreating(true)} disabled={busy}>จัดทำรายงานรุ่นใหม่</Button>}
      </div>
      <div aria-live="polite" className="mb-2">{result && <Alert tone={result.tone} title={result.title} />}</div>
      {reports === null ? !result && <p className="text-muted-foreground">กำลังโหลด…</p> : reports.length === 0 ? (
        <p className="py-4 text-center text-muted-foreground">ยังไม่มีรายงาน บันทึกสรุปผลก่อน แล้วกด “จัดทำรายงานรุ่นใหม่”</p>
      ) : (
        <ul>
          {reports.map((r) => (
            <li key={r.id} className="border-t py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 basis-64 text-sm">
                  <p className="mb-1 flex flex-wrap items-center gap-2"><b className="text-base font-semibold">รุ่นที่ {r.version}</b><Badge tone={TONE[r.status]}>{REPORT_STATUS[r.status]}</Badge></p>
                  <p className="text-muted-foreground">ข้อมูล ณ {formatDateTime(r.dataAsOf)} · หลักฐาน {r.snapshot.evidence.length} ไฟล์</p>
                  {r.certifiedAt && <p className="text-muted-foreground">รับรองโดย {r.certifiedByName} · {formatDateTime(r.certifiedAt)}</p>}
                  {r.exportedAt && <p className="text-muted-foreground">{r.pack?.channel === "push" ? "ส่งให้ P1+P2" : "จัดทำชุดหลักฐานเป็นไฟล์"} · {formatDateTime(r.exportedAt)}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link href={`/organizer/reports/${r.id}/print`} className={small}>ดูและพิมพ์<span className="sr-only"> รุ่นที่ {r.version}</span></Link>
                  <a href={`/api/v1/reports/${r.id}/pdf`} className={small}>PDF<span className="sr-only"> รุ่นที่ {r.version}</span></a>
                  {!purged && <a href={`/api/v1/reports/${r.id}/xlsx`} className={small}>XLSX รายชื่อ<span className="sr-only"> รุ่นที่ {r.version}</span></a>}
                  {r.status === "draft" && <Button size="sm" disabled={busy} onClick={() => setCertifying(r)}>รับรองรายงาน…<span className="sr-only"> รุ่นที่ {r.version}</span></Button>}
                  {r.status === "certified" && !r.pack && <Button size="sm" disabled={busy} onClick={() => send(r, "push")}>ส่งออกให้ P1+P2<span className="sr-only"> รุ่นที่ {r.version}</span></Button>}
                  {r.status === "exported" && <Button size="sm" variant="outline" onClick={() => downloadPack(r)}>ชุดหลักฐาน (ZIP)<span className="sr-only"> รุ่นที่ {r.version}</span></Button>}
                </div>
              </div>
              {r.status === "certified" && r.pack && (
                <Alert tone="warn" className="mt-3" title={r.pack.status === "failed" ? `ส่งออกไม่สำเร็จ: ${r.pack.lastError}` : "การส่งออกครั้งก่อนยังไม่เสร็จ"}>
                  <p>รายงานรุ่นนี้ยังรับรองอยู่ ส่งซ้ำได้โดยไม่เกิดรายการซ้ำที่ P1+P2</p>
                  <span className="mt-2 flex flex-wrap gap-2 text-foreground">
                    <Button size="sm" disabled={busy} onClick={() => send(r, "push")}>ลองส่งอีกครั้ง</Button>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => send(r, "file")}>ทำเป็นไฟล์แทน</Button>
                  </span>
                </Alert>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-muted-foreground">XLSX มีรายชื่อและชั่วโมงปัจจุบัน ไม่ใช่ข้อมูล ณ รุ่นของรายงาน จึงใช้ภายในเท่านั้น ชุดที่ส่งให้ P1+P2 มีเฉพาะข้อมูลรวม</p>

      <Dialog open={creating} onClose={() => setCreating(false)} title="จัดทำรายงานรุ่นใหม่">
        <CreateForm activityId={activity.id} busy={busy} onCancel={() => setCreating(false)}
          onCreate={async (body) => { await act(`/activities/${activity.id}/reports`, body, "จัดทำรายงานรุ่นใหม่แล้ว ตรวจเนื้อหาก่อนรับรอง"); setCreating(false); }} />
      </Dialog>
      <Dialog open={certifying !== null} onClose={() => setCertifying(null)} title={`รับรองรายงานรุ่นที่ ${certifying?.version ?? ""}`}>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>คุณตรวจเนื้อหาและหลักฐานของรุ่นนี้แล้ว</li>
          <li>รุ่นที่รับรองแล้วแก้ไขหรือยกเลิกการรับรองไม่ได้ ถ้าข้อมูลเปลี่ยนต้องจัดทำรุ่นใหม่</li>
          <li>ระบบบันทึกชื่อและเวลาที่คุณรับรอง</li>
          <li>หลังรับรองจึงส่งออกให้ P1+P2 ได้ การรับรองยังไม่ส่งข้อมูลออก</li>
        </ul>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setCertifying(null)}>ยกเลิก</Button>
          <Button disabled={busy} onClick={async () => { await act(`/reports/${certifying!.id}/certify`, {}, `รับรองรายงานรุ่นที่ ${certifying!.version} แล้ว`); setCertifying(null); }}>ยืนยันรับรอง</Button>
        </div>
      </Dialog>
    </Card>
  );
}

function CreateForm({ activityId, busy, onCancel, onCreate }: { activityId: number; busy: boolean; onCancel: () => void; onCreate: (body: object) => void }) {
  const [files, setFiles] = useState<EvidenceFile[] | null>(null);
  const [chosen, setChosen] = useState<number[]>([]);
  const [clean, setClean] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    api<EvidenceFile[]>(`/activities/${activityId}/evidence`).then((r) => (r.ok ? setFiles(r.data) : setError("โหลดรายการหลักฐานไม่สำเร็จ"))).catch(() => setError("เชื่อมต่อระบบไม่ได้"));
  }, [activityId]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (chosen.length && !clean) return setError("กรุณายืนยันว่าไฟล์ที่เลือกไม่มีข้อมูลส่วนบุคคล");
    onCreate({ evidenceFileIds: chosen, ...(chosen.length ? { noPersonalData: true } : {}) });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 text-sm">
      <p className="text-muted-foreground">ระบบคัดลอกข้อมูลกิจกรรม จำนวน ชั่วโมงรวม และสรุปผลที่บันทึกไว้ ณ ตอนนี้</p>
      <fieldset>
        <legend className="mb-1 font-medium">ไฟล์หลักฐานที่ใช้ในรายงาน (ไม่เกิน {MAX_FILES} ไฟล์)</legend>
        {files === null ? !error && <p className="text-muted-foreground">กำลังโหลด…</p> : files.length === 0 ? (
          <p className="text-muted-foreground">ยังไม่มีไฟล์หลักฐาน <Link href={`/organizer/activities/${activityId}/evidence`} className="underline">แนบไฟล์</Link> หรือจัดทำรายงานโดยไม่มีไฟล์ก็ได้</p>
        ) : (
          <div className="max-h-60 overflow-y-auto">
            {files.map((f) => (
              <label key={f.id} className="flex items-start gap-2 py-1.5">
                <input type="checkbox" className="mt-1" checked={chosen.includes(f.id)} disabled={!chosen.includes(f.id) && chosen.length >= MAX_FILES}
                  onChange={() => setChosen(chosen.includes(f.id) ? chosen.filter((x) => x !== f.id) : [...chosen, f.id])} />
                <span className="min-w-0 break-words">{f.name} <span className="text-muted-foreground">รุ่นที่ {f.version} · {formatSize(f.size)}</span></span>
              </label>
            ))}
          </div>
        )}
      </fieldset>
      {chosen.length > 0 && (
        <label className="flex items-start gap-2 rounded-2xl border p-3">
          <input type="checkbox" className="mt-1" checked={clean} onChange={(e) => { setClean(e.target.checked); setError(""); }} />
          <span>ไฟล์ที่เลือกไม่มีชื่อ รหัส ใบหน้าที่ระบุตัวได้ หรือข้อมูลส่วนบุคคลอื่นของนักศึกษา เพราะไฟล์จะส่งให้ P1+P2 ด้วย</span>
        </label>
      )}
      {error && <Alert tone="no" title={error} />}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>ยกเลิก</Button>
        <Button type="submit" disabled={busy || files === null}>{busy ? "กำลังจัดทำ…" : "จัดทำรายงาน"}</Button>
      </div>
    </form>
  );
}
