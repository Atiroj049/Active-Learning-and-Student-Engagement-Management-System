"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FileButton } from "@/components/ui/file-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, formatDateTime, formatSize, type Activity, type EvidenceFile } from "@/lib/api";

const MAX_MB = 20; // same as EVIDENCE_MAX_MB in the API, which decides; this only saves a long upload that would be refused
const TYPE_LABEL: Record<string, string> = { "application/pdf": "PDF", "image/jpeg": "JPG", "image/png": "PNG" };

// The evidence part of SC-07 (P5-FR06.01, P5-CFR02); a report version picks its files from here
export default function EvidencePage() {
  const { id } = useParams<{ id: string }>();
  const [name, setName] = useState("");
  const [files, setFiles] = useState<EvidenceFile[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<{ tone: "ok" | "no"; title: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<Activity>(`/activities/${id}`).then((r) => r.ok && setName(r.data.name));
    api<EvidenceFile[] & { message?: string }>(`/activities/${id}/evidence`)
      .then((r) => (r.ok ? setFiles(r.data) : setLoadError(r.data?.message ?? "โหลดรายการหลักฐานไม่สำเร็จ กรุณาลองใหม่")))
      .catch(() => setLoadError("เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่"));
  }, [id]);

  function choose(f: File | null) {
    const tooLarge = f !== null && f.size > MAX_MB * 1024 * 1024;
    setResult(tooLarge ? { tone: "no", title: `ไฟล์ต้องไม่เกิน ${MAX_MB} MB` } : null);
    setFile(tooLarge ? null : f);
    if (tooLarge) input.current!.value = "";
  }

  async function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!file) {
      setResult({ tone: "no", title: "กรุณาเลือกไฟล์ก่อน" });
      return input.current!.focus();
    }
    const form = e.currentTarget;
    setBusy(true);
    setResult(null);
    const r = await api<EvidenceFile & { message?: string }>(`/activities/${id}/evidence`, { method: "POST", body: new FormData(form) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setResult({ tone: "no", title: r?.data?.message ?? "แนบไฟล์ไม่สำเร็จ กรุณาลองใหม่" });
    setFiles((list) => [r.data, ...(list ?? [])]);
    setResult({ tone: "ok", title: `แนบ “${r.data.name}” แล้ว${r.data.version > 1 ? ` เป็นรุ่นที่ ${r.data.version}` : ""}` });
    form.reset();
    setFile(null);
  }

  return (
    <>
      <nav aria-label="breadcrumb" className="mb-3 text-sm text-muted-foreground">
        <Link href="/organizer/activities" className="hover:underline">กิจกรรมของฉัน</Link> / หลักฐาน
      </nav>
      <PageTitle title="หลักฐานกิจกรรม" sub={name} />
      {loadError ? <Alert tone="no" title={loadError} /> : files === null ? <p className="text-muted-foreground">กำลังโหลด…</p> : (
        <div className="grid items-start gap-4 md:grid-cols-[2fr_1fr]">
          <Card className="p-5">
            <h2 className="mb-2 text-lg font-semibold">ไฟล์ที่แนบแล้ว ({files.length})</h2>
            {files.length === 0 ? <p className="py-6 text-center text-muted-foreground">ยังไม่มีไฟล์หลักฐาน</p> : (
              <ul>
                {files.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 border-t py-3">
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="break-words font-medium">{f.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {TYPE_LABEL[f.mimeType]} · {formatSize(f.size)} · รุ่นที่ {f.version} · {formatDateTime(f.uploadedAt)}
                      </p>
                      {f.note && <p className="break-words text-sm">{f.note}</p>}
                    </div>
                    {/* shortcut: an expired session shows the API's 401 text here, fetch the file as a blob if that bothers people */}
                    <a href={`/api/v1/evidence/${f.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                      ดาวน์โหลด<span className="sr-only"> {f.name} รุ่นที่ {f.version}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-5">
            <form onSubmit={upload} className="flex flex-col gap-4">
              <h2 className="text-lg font-semibold">แนบไฟล์หลักฐาน</h2>
              <div className="flex flex-col gap-1.5">
                <FileButton ref={input} id="file" name="file" accept=".pdf,.jpg,.jpeg,.png" describedBy="file-hint file-name" disabled={busy} onChoose={choose}>เลือกไฟล์</FileButton>
                <p id="file-name" className="break-words text-sm">{file ? `${file.name} (${formatSize(file.size)})` : "ยังไม่ได้เลือกไฟล์"}</p>
                <p id="file-hint" className="text-sm text-muted-foreground">รองรับไฟล์ .pdf, .jpg, .jpeg หรือ .png ไม่เกิน {MAX_MB} MB ต่อไฟล์ ถ้าชื่อซ้ำ ระบบเก็บเป็นรุ่นถัดไป</p>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="note">คำอธิบาย (ไม่บังคับ)</Label>
                <Input id="note" name="note" maxLength={200} disabled={busy} placeholder="เช่น ใบลงชื่อวันที่ 1" />
              </div>
              <Button type="submit" disabled={busy}>{busy ? "กำลังแนบไฟล์…" : "แนบไฟล์"}</Button>
              <div aria-live="polite">{result && <Alert tone={result.tone} title={result.title} />}</div>
            </form>
          </Card>
        </div>
      )}
    </>
  );
}
