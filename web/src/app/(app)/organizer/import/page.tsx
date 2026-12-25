"use client";

import { useRef, useState } from "react";
import { PageTitle, useAccount } from "@/components/app-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FileButton } from "@/components/ui/file-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, formatDate, formatDateTime, formatSize, type ImportReceipt, type PartnerRowError } from "@/lib/api";
import { selectClass } from "@/lib/utils";

const MAX_MB = 10; // same as the API, which decides
const TYPES = ".csv, .xlsx หรือ .json";
const KIND: Record<string, string> = { programme: "หลักสูตร", term: "ภาคการศึกษา", course: "รายวิชา", improvement: "ข้อเสนอปรับปรุง" };
const STATUS = { preview: ["warn", "รอยืนยัน"], committed: ["ok", "นำเข้าแล้ว"], rejected: ["no", "มีข้อผิดพลาด"] } as const;
type PartnerFailure = { message?: string; errors?: PartnerRowError[] };

// SC-11 (P5-CFR01.02, P5-CFR01.03): check a pack first, then confirm it
export default function ImportPage() {
  const account = useAccount();
  const [interfaceId, setInterfaceId] = useState("IF01");
  const [file, setFile] = useState<File | null>(null);
  const [batchNo, setBatchNo] = useState("");
  const [receipt, setReceipt] = useState<ImportReceipt | null>(null);
  const [failure, setFailure] = useState<PartnerFailure | null>(null);
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  if (!account.canImport) return <Alert tone="no" title="บัญชีนี้ไม่มีสิทธิ์นำเข้าข้อมูลอ้างอิง" />;

  async function run(path: string, init?: RequestInit) {
    setBusy(true);
    setFailure(null);
    setDone("");
    const r = await api<ImportReceipt & PartnerFailure>(path, init).catch(() => null);
    setBusy(false);
    if (r?.ok) setReceipt(r.data);
    else setFailure({ message: r?.data?.message ?? "เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่", errors: r?.data?.errors });
    return !!r?.ok;
  }

  function choose(f: File | null) {
    const why = !f ? "" : !/\.(csv|xlsx|json)$/i.test(f.name) ? `รองรับเฉพาะไฟล์ ${TYPES}` : f.size > MAX_MB * 1024 * 1024 ? `ไฟล์นำเข้าต้องไม่เกิน ${MAX_MB} MB` : "";
    setFailure(why ? { message: why } : null);
    setFile(why ? null : f);
    if (why) input.current!.value = "";
  }

  async function check(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return setFailure({ message: `กรุณาเลือกไฟล์ก่อน (${TYPES})` });
    setReceipt(null);
    // A JSON pack is already an envelope and names its own interface
    if (/\.json$/i.test(file.name)) {
      const body = (await file.text()).replace(/^\uFEFF/, "");
      try { JSON.parse(body); } catch { return setFailure({ message: "อ่านไฟล์ .json ไม่ได้ ต้องเป็นชุดข้อมูล JSON ที่ถูกต้อง" }); }
      return run("/import-batches", { method: "POST", body });
    }
    const form = new FormData();
    form.append("interface_id", interfaceId);
    form.append("mapping_profile_id", "p5-reference-v1");
    form.append("file", file);
    run("/import-batches", { method: "POST", body: form });
  }

  function openBatch(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d+$/.test(batchNo.trim())) return setFailure({ message: "กรุณากรอกเลขชุดข้อมูลเป็นตัวเลข" });
    setReceipt(null);
    run(`/import-batches/${batchNo.trim()}`);
  }

  async function commit() {
    if (await run(`/import-batches/${receipt!.import_batch_id}/commit`, { method: "POST", body: JSON.stringify({ checksum: receipt!.checksum }) })) setDone("นำเข้าแล้ว ข้อมูลชุดนี้ใช้ได้ทันที");
  }

  return (
    <>
      <PageTitle title="นำเข้าข้อมูลอ้างอิง" sub="ตรวจตัวอย่างก่อน แล้วจึงยืนยัน ข้อมูลที่ใช้อยู่ไม่เปลี่ยนจนกว่าจะยืนยัน" />
      <div className="mb-4 grid items-start gap-4 md:grid-cols-[2fr_1fr]">
        <Card className="p-5">
          <form onSubmit={check} className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold">ตรวจไฟล์</h2>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="interface">ประเภทข้อมูล (ใช้กับไฟล์ .csv และ .xlsx ส่วนไฟล์ .json ระบุไว้ในไฟล์แล้ว)</Label>
              <select id="interface" className={selectClass} value={interfaceId} onChange={(e) => setInterfaceId(e.target.value)}>
                <option value="IF01">IF01 · หลักสูตร ภาคการศึกษา รายวิชา PLO และ CLO</option>
                <option value="IF09">IF09 · ข้อเสนอปรับปรุง</option>
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <FileButton ref={input} id="file" accept=".csv,.xlsx,.json" describedBy="file-name file-hint" disabled={busy} onChoose={choose}>เลือกไฟล์</FileButton>
              <p id="file-name" className="break-words text-sm">{file ? `${file.name} (${formatSize(file.size)})` : "ยังไม่ได้เลือกไฟล์"}</p>
              <p id="file-hint" className="text-sm text-muted-foreground">รองรับไฟล์ {TYPES} (ชุดข้อมูล JSON) ไม่เกิน {MAX_MB} MB</p>
            </div>
            <details className="text-sm">
              <summary className="cursor-pointer underline">คอลัมน์ที่ต้องมีในไฟล์ .csv และ .xlsx</summary>
              <p className="mt-1 break-words font-mono text-[13px]">source_record_id, source_record_version, kind, code, version, label, parent_code, valid_from, valid_to</p>
            </details>
            <Button type="submit" disabled={busy} className="self-start">{busy ? "กำลังตรวจ…" : "ตรวจข้อมูล"}</Button>
          </form>
        </Card>
        <Card className="p-5">
          <form onSubmit={openBatch} className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold">เปิดชุดที่ส่งเข้ามาแล้ว</h2>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="batch">เลขชุดข้อมูล</Label>
              <Input id="batch" inputMode="numeric" value={batchNo} onChange={(e) => setBatchNo(e.target.value)} aria-describedby="batch-hint" />
              <p id="batch-hint" className="text-sm text-muted-foreground">เลข import_batch_id ที่ P1+P2 ได้รับเมื่อส่งชุดเข้ามา</p>
            </div>
            <Button type="submit" variant="outline" disabled={busy} className="self-start">เปิดชุดข้อมูล</Button>
          </form>
        </Card>
      </div>

      <div aria-live="polite" className="mb-4 flex flex-col gap-3">
        {done && <Alert tone="ok" title={done} />}
        {failure && <Alert tone="no" title={failure.message!}>{failure.errors && <RowErrors errors={failure.errors} />}</Alert>}
      </div>
      {receipt && <Receipt r={receipt} busy={busy} onCommit={commit} />}
    </>
  );
}

function RowErrors({ errors }: { errors: PartnerRowError[] }) {
  const MAX = 100;
  return (
    <ul className="list-disc pl-5">
      {errors.slice(0, MAX).map((e, i) => <li key={i} className="break-words">{e.row !== undefined && `รายการที่ ${e.row} `}{e.field && <b>{e.field}</b>} {e.message}</li>)}
      {errors.length > MAX && <li>และอีก {errors.length - MAX} ข้อ</li>}
    </ul>
  );
}

function Receipt({ r, busy, onCommit }: { r: ImportReceipt; busy: boolean; onCommit: () => void }) {
  const failed = r.rejected_count > 0; // one bad row blocks the whole pack
  const [tone, label] = STATUS[failed ? "rejected" : r.status];
  return (
    <Card className="p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 text-sm">
          <h2 className="mb-1 flex flex-wrap items-center gap-2 text-lg font-semibold">ชุดข้อมูลเลขที่ {r.import_batch_id}<Badge tone={tone}>{label}</Badge></h2>
          <p className="break-all text-muted-foreground">{r.interface_id} · {r.source_system} · {r.batch_id}</p>
          <p className="text-muted-foreground">รับเข้าเมื่อ {formatDateTime(r.received_at)}{r.committed_at && ` · นำเข้าเมื่อ ${formatDateTime(r.committed_at)}`}</p>
        </div>
        {r.status === "preview" && !failed && <Button onClick={onCommit} disabled={busy}>{busy ? "กำลังนำเข้า…" : `ยืนยันนำเข้า ${r.accepted_count} รายการ`}</Button>}
      </div>
      <p className="mb-3 text-sm">ผ่าน <b>{r.accepted_count}</b> รายการ · ต้องแก้ไข <b>{r.rejected_count}</b> รายการ</p>
      {r.errors.length > 0 && <Alert tone="no" className="mb-4" title="แก้ไขไฟล์ต้นทางให้ครบก่อน จึงนำเข้าได้"><RowErrors errors={r.errors} /></Alert>}
      {r.sample.length > 0 && (
        <>
          <h3 className="mb-1 font-semibold">ตัวอย่าง {r.sample.length} รายการแรก</h3>
          <table className="responsive-table w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr className="border-b"><th className="py-2 font-medium">ชนิด</th><th className="font-medium">รหัส</th><th className="font-medium">รุ่น</th><th className="font-medium">ชื่อ</th><th className="font-medium">อยู่ภายใต้</th><th className="font-medium">ช่วงที่ใช้</th></tr>
            </thead>
            <tbody>
              {r.sample.map((s, i) => (
                <tr key={i} className="border-b align-top last:border-0">
                  <td className="py-2" data-label="ชนิด">{KIND[s.kind] ?? s.kind}</td>
                  <td className="py-2" data-label="รหัส">{s.code}</td>
                  <td className="py-2" data-label="รุ่น">{s.version}</td>
                  <td className="py-2" data-label="ชื่อ"><span className="min-w-0 break-words">{s.label}</span></td>
                  <td className="py-2" data-label="อยู่ภายใต้">{s.parent_code ?? "—"}</td>
                  <td className="py-2" data-label="ช่วงที่ใช้">{s.valid_from ? `${formatDate(s.valid_from)}${s.valid_to ? ` – ${formatDate(s.valid_to)}` : ""}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Card>
  );
}
