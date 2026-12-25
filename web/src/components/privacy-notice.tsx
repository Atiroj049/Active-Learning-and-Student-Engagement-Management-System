"use client";

import { useEffect, useState } from "react";
import { PageTitle } from "@/components/app-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, formatDate, formatDateTime, type ApiError, type PrivacyNotice } from "@/lib/api";

// SC-13 (DR-07–DR-09): shown before anything else until the current version is acknowledged, and at /privacy at any time
export function PrivacyNoticeCard({ onAcknowledged }: { onAcknowledged?: () => void }) {
  const [notice, setNotice] = useState<PrivacyNotice | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => api<PrivacyNotice>("/privacy-notice").then((r) => (r.ok ? setNotice(r.data) : setError("โหลดประกาศไม่สำเร็จ กรุณารีเฟรชหน้านี้")))
    .catch(() => setError("เชื่อมต่อระบบไม่ได้ กรุณารีเฟรชหน้านี้"));
  useEffect(() => { load(); }, []);

  async function acknowledge() {
    setBusy(true);
    setError("");
    const r = await api<ApiError>("/privacy-notice/acknowledgements", { method: "POST", body: JSON.stringify({ noticeVersion: notice!.version }) }).catch(() => null);
    setBusy(false);
    if (r?.ok) return onAcknowledged?.();
    setError(r?.data?.message ?? "บันทึกไม่สำเร็จ กรุณาลองใหม่");
    if (r?.status === 409) load(); // a newer version came out while this one was open
  }

  return (
    <div className="mx-auto max-w-[760px]">
      <PageTitle title="ประกาศความเป็นส่วนตัว" sub={notice ? `รุ่น ${notice.version} · มีผล ${formatDate(notice.effectiveDate)}` : undefined} />
      {error && <Alert tone="no" title={error} className="mb-4" />}
      {!notice ? !error && <p className="text-muted-foreground">กำลังโหลด…</p> : (
        <Card className="p-5">
          <Markdown text={notice.content} />
          <hr className="my-4" />
          {onAcknowledged ? (
            <div className="flex flex-col items-start gap-3">
              <p className="text-sm text-muted-foreground">กดเพื่อยืนยันว่าอ่านประกาศแล้ว ระบบบันทึกรุ่นที่อ่านและเวลา จากนั้นจึงใช้งานระบบต่อได้</p>
              <Button onClick={acknowledge} disabled={busy}>{busy ? "กำลังบันทึก…" : "รับทราบประกาศ"}</Button>
            </div>
          ) : notice.acknowledgedAt && <p className="text-sm text-muted-foreground">คุณรับทราบประกาศรุ่นนี้เมื่อ {formatDateTime(notice.acknowledgedAt)}</p>}
        </Card>
      )}
    </div>
  );
}

// shortcut: only what the notice uses (## heading, - list, **bold**, paragraph), add a Markdown library if a notice needs links or tables
function Markdown({ text }: { text: string }) {
  const bold = (s: string) => s.split(/\*\*(.+?)\*\*/).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
  return (
    <div className="flex flex-col gap-3">
      {text.trim().split(/\n(?=## )|\n{2,}|(?<=^## .*)\n/m).map((block, i) => {
        if (block.startsWith("## ")) return <h2 key={i} className="mt-2 text-lg font-semibold">{bold(block.slice(3))}</h2>;
        const lines = block.split("\n");
        return lines.every((l) => l.startsWith("- "))
          ? <ul key={i} className="flex list-disc flex-col gap-1 pl-5">{lines.map((l, j) => <li key={j}>{bold(l.slice(2))}</li>)}</ul>
          : <p key={i} className="whitespace-pre-line">{bold(block)}</p>;
      })}
    </div>
  );
}
