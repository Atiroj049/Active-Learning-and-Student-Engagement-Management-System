"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { notFound, useSearchParams } from "next/navigation";
import jsQR from "jsqr";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { eticketEnabled } from "@/lib/utils";
import { api, formatDate, type Activity, type AttendanceSheet, type ScanResult } from "@/lib/api";

type Shown = { tone: "ok" | "warn" | "no"; title: string; text: string; scan?: ScanResult; at: string };
const nowHM = () => new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" });

// Short beep + vibration so the recorder notices a result without looking (wireframe 11 note)
function signal(ok: boolean) {
  navigator.vibrate?.(ok ? 80 : [60, 60, 60]);
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    o.frequency.value = ok ? 880 : 220;
    o.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.15);
  } catch { /* sound is optional */ }
}

// Wireframe 11 / CR-8: camera scan for one activity day; the list check-in stays the fallback.
export default function ScanPage() {
  if (!eticketEnabled) notFound();
  return <Scanner />;
}

function Scanner() {
  const params = useSearchParams();
  const activityId = params.get("activity") ?? "";
  const day = params.get("day") ?? "";
  const [activity, setActivity] = useState<Activity | null>(null);
  const [sheet, setSheet] = useState<AttendanceSheet | null>(null);
  const [camera, setCamera] = useState<"starting" | "on" | "off">("starting");
  const [shown, setShown] = useState<Shown | null>(null);
  const [recent, setRecent] = useState<Shown[]>([]);
  const [manual, setManual] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const busy = useRef(false);
  const last = useRef({ token: "", at: 0 });

  const loadSheet = () => api<AttendanceSheet>(`/activities/${activityId}/attendance?day=${day}`).then((r) => r.ok && setSheet(r.data));
  useEffect(() => {
    api<Activity>(`/activities/${activityId}`).then((r) => r.ok && setActivity(r.data));
    loadSheet();
  }, [activityId, day]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(token: string) {
    // A QR held in front of the camera is read once: ignore it until it has been out of view for 3 s
    const seenRecently = token === last.current.token && Date.now() - last.current.at < 3000;
    if (seenRecently) last.current.at = Date.now();
    if (busy.current || seenRecently) return;
    busy.current = true;
    last.current = { token, at: Date.now() };
    const r = await api<ScanResult & { message?: string; code?: string }>(`/activities/${activityId}/attendance/${day}/scan`, {
      method: "POST", body: JSON.stringify({ token }),
    });
    busy.current = false;
    let s: Shown;
    if (r.ok && r.data.result === "checked_in") {
      s = { tone: "ok", title: "เช็กอินแล้ว", text: `บันทึก ${r.data.hours} ชม.${r.data.hours ? " (สูงสุดของวัน)" : " (กิจกรรมไม่นับชั่วโมง)"} · เทียบชื่อและรหัสกับบัตรนักศึกษา`, scan: r.data, at: r.data.recordedAt };
    } else if (r.ok) {
      s = { tone: "warn", title: "เช็กอินไปแล้ววันนี้", text: `เช็กอินเมื่อ ${r.data.recordedAt} ไม่นับเพิ่ม`, scan: r.data, at: nowHM() };
    } else {
      const msg = r.data?.message ?? "สแกนไม่สำเร็จ";
      const cut = msg.indexOf(": "); // API messages read "title: detail"
      s = { tone: "no", title: cut < 0 ? msg : msg.slice(0, cut), text: cut < 0 ? "" : msg.slice(cut + 2), at: nowHM() };
    }
    signal(s.tone === "ok");
    setShown(s);
    setRecent((list) => [s, ...list].slice(0, 8));
    loadSheet();
  }

  async function undo(scan: ScanResult) {
    const r = await api(`/activities/${activityId}/attendance/${day}/${scan.studentRef}/scan`, { method: "DELETE" });
    setShown({ tone: r.ok ? "warn" : "no", title: r.ok ? "ยกเลิกเช็กอินแล้ว" : "ยกเลิกไม่สำเร็จ", text: r.ok ? `${scan.displayName} กลับเป็น “รอตรวจสอบ”` : "ให้แก้ไขจากหน้ารายชื่อพร้อมเหตุผล", at: nowHM() });
    loadSheet();
  }

  // Camera loop: draw frames to a canvas and decode with jsQR (works on browsers without BarcodeDetector)
  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    let cancelled = false;
    const canvas = document.createElement("canvas");
    const media = navigator.mediaDevices?.getUserMedia({ video: { facingMode: "environment" } }) ?? Promise.reject(new Error("no camera API"));
    media.then((s) => {
      // The effect may have been cleaned up while the camera prompt was open (React Strict Mode runs it twice in dev):
      // a late stream would replace the live one's srcObject and abort its play(), and the camera would stay on.
      if (cancelled) return s.getTracks().forEach((t) => t.stop());
      stream = s;
      const v = video.current!;
      v.srcObject = s;
      v.play().catch((e) => { if (e.name !== "AbortError") setCamera("off"); });
      setCamera("on");
      timer = window.setInterval(() => {
        if (!v.videoWidth) return;
        canvas.width = v.videoWidth; canvas.height = v.videoHeight;
        const g = canvas.getContext("2d", { willReadFrequently: true })!;
        g.drawImage(v, 0, 0);
        const code = jsQR(g.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: "dontInvert" });
        if (code?.data) submit(code.data);
      }, 250);
    }).catch(() => !cancelled && setCamera("off"));
    return () => { cancelled = true; window.clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [activityId, day]); // eslint-disable-line react-hooks/exhaustive-deps

  const listHref = `/organizer/attendance?${new URLSearchParams({ activity: activityId, day })}`;
  const dayNo = (activity?.days.findIndex((d) => d.day === day) ?? -1) + 1;
  const checked = sheet ? sheet.rows.filter((r) => r.status === "verified").length : 0;

  return (
    <>
      <nav aria-label="breadcrumb" className="mb-2 text-sm text-muted-foreground">
        <Link href={listHref} className="hover:underline">บันทึกการเข้าร่วม</Link> / สแกน E-ticket
      </nav>
      <h1 className="text-2xl font-semibold">สแกน E-ticket</h1>
      <p className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <b>{activity?.name ?? "…"}</b> · วันที่ {dayNo} · {day && formatDate(day)}
        <Link href={listHref} className={buttonVariants({ variant: "outline", size: "sm" })}>เปลี่ยนกิจกรรมหรือวัน</Link>
      </p>

      <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
        <Card className="flex flex-col gap-3 p-4">
          <div className="relative aspect-video overflow-hidden rounded-lg bg-neutral-900">
            <video ref={video} muted playsInline aria-label="ภาพจากกล้องสำหรับสแกน QR" className="size-full object-cover" />
            <span className="absolute left-3 top-3 rounded-full bg-black/70 px-2 py-0.5 text-xs text-white">
              {camera === "on" ? "● กล้องเปิดอยู่" : camera === "starting" ? "กำลังเปิดกล้อง…" : "กล้องปิดอยู่"}
            </span>
          </div>
          <p className="text-center text-xs text-muted-foreground">วาง QR ในกรอบ ระบบสแกนเองไม่ต้องกดปุ่ม มีเสียงและสั่นเมื่ออ่านได้</p>
          {camera === "off" && (
            <Alert tone="no" title="เปิดกล้องไม่ได้">
              อนุญาตให้เว็บนี้ใช้กล้องในการตั้งค่าเบราว์เซอร์แล้วลองอีกครั้ง (ต้องเปิดผ่าน HTTPS หรือ localhost) หรือ <Link href={listHref} className="underline">เช็กชื่อจากรายชื่อ</Link>
            </Alert>
          )}

          <div aria-live="assertive">
            {shown && (
              <div className={`rounded-lg border-2 p-4 ${shown.tone === "ok" ? "border-ok" : shown.tone === "warn" ? "border-warn" : "border-destructive"}`}>
                <p className="flex items-center gap-2"><Badge tone={shown.tone}>{shown.title}</Badge><span className="text-sm text-muted-foreground">{shown.at}</span></p>
                {shown.scan && <><p className="mt-1 text-2xl font-semibold">{shown.scan.displayName}</p><p className="text-xl font-semibold tracking-wide">{shown.scan.studentRef}</p></>}
                <p className="mt-1 text-sm text-muted-foreground">{shown.text}</p>
                {shown.tone === "ok" && shown.scan && (
                  <div className="mt-2 flex justify-end"><Button variant="outline" size="sm" onClick={() => undo(shown.scan!)}>ไม่ตรงกับบัตร: ยกเลิกเช็กอินนี้</Button></div>
                )}
              </div>
            )}
          </div>

          {sheet && (
            <div>
              <p className="text-sm">เช็กอินวันนี้ <b>{checked}</b> จาก {sheet.rows.length} คน</p>
              <div className="mt-1 h-2 rounded-full bg-secondary" role="progressbar" aria-valuemin={0} aria-valuemax={sheet.rows.length} aria-valuenow={checked} aria-label="จำนวนที่เช็กอินแล้ว">
                <div className="h-2 rounded-full bg-primary" style={{ width: `${sheet.rows.length ? (checked / sheet.rows.length) * 100 : 0}%` }} />
              </div>
            </div>
          )}
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) submit(manual.trim()); setManual(""); }}>
            {/* A USB/Bluetooth QR reader types the code and Enter here */}
            <div className="flex min-w-56 flex-1 flex-col gap-1.5">
              <Label htmlFor="ticket-code">หรือใส่รหัส E-ticket (เครื่องอ่าน QR)</Label>
              <Input id="ticket-code" value={manual} onChange={(e) => setManual(e.target.value)} autoComplete="off" />
            </div>
            <Button type="submit" variant="outline">ตรวจ</Button>
            <Link href={listHref} className={buttonVariants({ variant: "outline" })}>เช็กชื่อจากรายชื่อแทน</Link>
          </form>
        </Card>

        <Card className="h-fit p-4">
          <h2 className="mb-2 text-lg font-semibold">สแกนล่าสุด</h2>
          {recent.length === 0 ? <p className="text-sm text-muted-foreground">ยังไม่มีการสแกนในรอบนี้</p> : (
            <ul className="divide-y text-sm">
              {recent.map((s, i) => (
                <li key={i} className="flex items-center justify-between gap-2 py-2">
                  <span>{s.scan?.displayName ?? s.title}<br /><span className="text-muted-foreground">{s.scan ? `${s.scan.studentRef} · ` : ""}{s.at}</span></span>
                  <Badge tone={s.tone}>{s.tone === "ok" ? "เช็กอินแล้ว" : s.tone === "warn" ? "ซ้ำ ไม่นับเพิ่ม" : "ไม่ผ่าน"}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
