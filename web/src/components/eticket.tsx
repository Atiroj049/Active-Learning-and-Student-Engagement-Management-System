"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatRange, type Activity, type Ticket } from "@/lib/api";

// Wireframe 12 / CR-8: one QR per (activity, student) for every day; saved as a PNG so it opens offline.
export function ETicket({ activity, ticket }: { activity: Activity; ticket: Ticket }) {
  const [qr, setQr] = useState("");
  const [saved, setSaved] = useState<"ok" | "no" | null>(null);
  const when = formatRange(activity.days[0]?.day ?? null, activity.days.at(-1)?.day ?? null);

  useEffect(() => {
    QRCode.toDataURL(ticket.token, { margin: 1, width: 240, errorCorrectionLevel: "M" }).then(setQr);
  }, [ticket.token]);

  async function save() {
    try {
      const c = document.createElement("canvas");
      c.width = 720; c.height = 300;
      const g = c.getContext("2d")!;
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      const q = document.createElement("canvas");
      await QRCode.toCanvas(q, ticket.token, { margin: 1, width: 260 });
      g.drawImage(q, 20, 20);
      const font = getComputedStyle(document.body).fontFamily;
      g.fillStyle = "#111";
      const lines: [string, number][] = [[ticket.displayName, 30], [ticket.studentRef, 26], [activity.name, 20], [`${when} · ${activity.location}`, 20]];
      let y = 70;
      for (const [text, size] of lines) {
        g.font = `${size === 30 ? "bold " : ""}${size}px ${font}`;
        g.fillText(text, 300, y, 400);
        y += size + 22;
      }
      const a = document.createElement("a");
      a.href = c.toDataURL("image/png");
      a.download = `eticket-${ticket.studentRef}.png`;
      a.click();
      setSaved("ok");
    } catch {
      setSaved("no");
    }
  }

  return (
    <Card className="flex flex-col items-center gap-3 p-5 text-center">
      <div>
        <h2 className="text-lg font-semibold">E-ticket ของฉัน</h2>
        <p className="text-sm text-muted-foreground">แสดง QR นี้ให้ผู้บันทึกสแกนทุกวันที่มากิจกรรม</p>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- qr is a data: URL, next/image cannot optimize it */}
      {qr ? <img src={qr} alt={`QR E-ticket ของ ${ticket.displayName} ${ticket.studentRef}`} width={200} height={200} className="rounded-md border p-2" />
        : <div className="size-[200px] animate-pulse rounded-md bg-secondary" />}
      <div>
        <p className="text-xl font-semibold">{ticket.displayName}</p>
        <p className="text-lg font-semibold tracking-wide">{ticket.studentRef}</p>
        <p className="text-sm text-muted-foreground">{activity.name} · {when}</p>
      </div>
      <Button className="w-full" onClick={save} disabled={!qr}>บันทึกเป็นรูป</Button>
      <div aria-live="polite" className="w-full text-left">
        {saved === "ok" && <Alert tone="ok" title="บันทึกรูป E-ticket แล้ว">ไฟล์ eticket-{ticket.studentRef}.png อยู่ในรูปภาพหรือโฟลเดอร์ดาวน์โหลด</Alert>}
        {saved === "no" && <Alert tone="no" title="บันทึกรูปไม่สำเร็จ">กดค้างที่ QR แล้วเลือก “บันทึกรูปภาพ” หรือจับภาพหน้าจอแทนได้</Alert>}
      </div>
      <ul className="list-disc pl-5 text-left text-xs text-muted-foreground">
        <li>ใช้ QR เดียวกันได้ทุกวันของกิจกรรมนี้ เปิดจากรูปที่บันทึกไว้ได้แม้ไม่มีอินเทอร์เน็ต</li>
        <li>พกบัตรนักศึกษาไปด้วย ผู้บันทึกจะเทียบชื่อและรหัสกับบัตร</li>
        <li>อย่าส่ง QR ให้ผู้อื่น QR ผูกกับรหัสนักศึกษาของคุณ</li>
      </ul>
    </Card>
  );
}
