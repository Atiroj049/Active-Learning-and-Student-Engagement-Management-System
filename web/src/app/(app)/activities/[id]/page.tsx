"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAccount } from "@/components/app-shell";
import { StatusBadge, typeLabel } from "@/components/activity-status";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { ETicket } from "@/components/eticket";
import { eticketEnabled } from "@/lib/utils";
import { api, formatDayLong, isFull, type Activity, type Reference, type Ticket } from "@/lib/api";

// FR02.03–FR02.05, FR02.07: the API names the reason; each gets its own message (wireframe 02)
const REFUSED: Record<string, [string, string]> = {
  REGISTRATION_DUPLICATE: ["คุณลงทะเบียนกิจกรรมนี้แล้ว", "ระบบไม่เพิ่มรายการซ้ำ"],
  REGISTRATION_CLOSED: ["กิจกรรมปิดรับลงทะเบียนแล้ว", "ไม่สามารถลงทะเบียนเพิ่มได้"],
  REGISTRATION_FULL: ["กิจกรรมรับครบแล้ว", "จำนวนผู้ลงทะเบียนครบตามที่ผู้จัดกำหนดแล้ว"],
  STUDENT_NOT_FOUND: ["ไม่พบข้อมูลนักศึกษา", "ตรวจสอบรหัสนักศึกษาไม่ได้ กรุณาติดต่อผู้จัดกิจกรรม"],
};

export default function ActivityDetailPage() {
  const { id } = useParams<{ id: string }>();
  const account = useAccount();
  const [activity, setActivity] = useState<Activity | null | undefined>(undefined);
  const [ref, setRef] = useState<Reference | null>(null);
  const [result, setResult] = useState<{ tone: "ok" | "no"; title: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [ticket, setTicket] = useState<Ticket | null>(null);

  const load = () => api<Activity>(`/activities/${id}`).then((r) => {
    if (!r.ok && r.status !== 404) throw new Error();
    setLoadError("");
    setActivity(r.ok ? r.data : null);
    if (eticketEnabled && r.ok && r.data.registered) api<Ticket>(`/activities/${id}/ticket`).then((t) => t.ok && setTicket(t.data)).catch(() => {});
  }).catch(() => setLoadError("โหลดข้อมูลล่าสุดไม่สำเร็จ กรุณารีเฟรชหน้านี้"));
  useEffect(() => {
    load();
    api<Reference>("/reference").then((r) => r.ok && setRef(r.data)).catch(() => {});
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function register() {
    setBusy(true);
    const r = await api<{ code?: string; message?: string }>(`/activities/${id}/registrations`, { method: "POST" }).catch(() => null);
    setBusy(false);
    if (!r) return setResult({ tone: "no", title: "เชื่อมต่อระบบไม่ได้", text: "ยังไม่ทราบผลการลงทะเบียน กรุณาตรวจสอบอินเทอร์เน็ตแล้วกดลงทะเบียนอีกครั้ง" });
    if (r.ok) setResult({ tone: "ok", title: "ลงทะเบียนสำเร็จ", text: "คุณอยู่ในรายชื่อผู้ลงทะเบียนกิจกรรมนี้แล้ว" });
    else {
      const [title, text] = REFUSED[r.data?.code ?? ""] ?? [r.data?.message ?? "ลงทะเบียนไม่สำเร็จ", "กรุณาลองใหม่"];
      setResult({ tone: "no", title, text });
    }
    load();
  }

  if (activity === undefined && loadError) return <Alert tone="no" title={loadError} />;
  if (activity === undefined) return <p className="text-muted-foreground">กำลังโหลด…</p>;
  if (activity === null) return <Card className="p-8 text-center">ไม่พบกิจกรรม <Link href="/activities" className="underline">กลับไปรายการกิจกรรม</Link></Card>;

  return (
    <>
      <nav aria-label="breadcrumb" className="mb-3 text-sm text-muted-foreground">
        <Link href="/activities" className="hover:underline">รายการกิจกรรม</Link> / รายละเอียด
      </nav>
      {loadError && <Alert tone="no" title={loadError} className="mb-4" />}
      <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
        <Card className="flex flex-col gap-4 p-5">
          <div className="flex flex-wrap gap-2">
            <StatusBadge open={activity.registrationOpen} full={isFull(activity)} />
            <Badge>{typeLabel(ref, activity.activityType)}</Badge>
          </div>
          <div>
            <h1 className="text-2xl font-semibold">{activity.name}</h1>
            <p className="text-sm text-muted-foreground">ผู้จัด: {activity.organizerName}</p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- private image behind the session, the optimizer cannot fetch it */}
          {activity.posterAlt && <img src={`/api/v1/activities/${activity.id}/poster`} alt={activity.posterAlt} className="max-h-[36rem] w-full rounded-lg border bg-secondary object-contain" />}
          {activity.description && (
            <section>
              <h2 className="mb-1 text-lg font-semibold">รายละเอียด</h2>
              <p className="whitespace-pre-line break-words">{activity.description}</p>
            </section>
          )}
          <section>
            <h2 className="mb-1 text-lg font-semibold">เป้าหมาย</h2>
            <p>{activity.goal}</p>
          </section>
          <section>
            <h2 className="mb-2 text-lg font-semibold">กำหนดการและชั่วโมง</h2>
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr className="border-b"><th className="py-2 font-medium">วันกิจกรรม</th><th className="font-medium">เวลา</th><th className="font-medium">ชั่วโมงสูงสุด/วัน</th>{ticket && <th className="font-medium">การเช็กอินของฉัน</th>}</tr>
              </thead>
              <tbody>
                {activity.days.map((d, i) => (
                  <tr key={d.day} className="border-b last:border-0">
                    <td className="py-2">วันที่ {i + 1} · {formatDayLong(d.day)}</td>
                    <td>{d.startsAt}–{d.endsAt}</td>
                    <td>{d.maxHours ? `${d.maxHours} ชม.` : "ไม่นับชั่วโมง"}</td>
                    {ticket && <td><CheckIn d={ticket.days.find((t) => t.day === d.day)} /></td>}
                  </tr>
                ))}
              </tbody>
            </table>
            {activity.countsHours && <p className="mt-2 text-sm text-muted-foreground">ชั่วโมงที่ได้รับจริงขึ้นกับการบันทึกของผู้บันทึกการเข้าร่วมตามหลักฐาน</p>}
          </section>
          <hr />
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-muted-foreground">สถานที่</dt><dd>{activity.location}</dd>
            <dt className="text-muted-foreground">ประเภท</dt><dd>{typeLabel(ref, activity.activityType)}</dd>
            <dt className="text-muted-foreground">ผลลัพธ์การเรียนรู้</dt>
            <dd className="flex flex-wrap gap-1.5">
              {activity.outcomes.length === 0 ? "—" : activity.outcomes.map((o) => (
                <Badge key={`${o.kind}${o.code}${o.courseCode}`}>{o.courseCode ? `${o.code} · ${o.courseCode}` : o.code}</Badge>
              ))}
            </dd>
            <dt className="text-muted-foreground">ผู้มีสิทธิ์ลงทะเบียน</dt><dd>นักศึกษาทุกชั้นปี</dd>
          </dl>
        </Card>

        <aside>
          <Card className="flex flex-col gap-3 p-5">
            <h2 className="text-lg font-semibold">ลงทะเบียน</h2>
            <p className="text-sm">
              ลงทะเบียนแล้ว <b>{activity.registeredCount}</b> {activity.capacity ? <>จาก <b>{activity.capacity}</b> ที่นั่ง</> : "คน (ไม่จำกัดจำนวน)"}
            </p>
            {account.role === "student" ? (
              <>
                <p className="text-sm text-muted-foreground">รหัสนักศึกษา: {account.ref}</p>
                {activity.registered ? (
                  <Badge tone="ok" className="self-start">คุณลงทะเบียนกิจกรรมนี้แล้ว</Badge>
                ) : (
                  // Stays clickable when closed/full so the student gets the reason (FR02.04, FR02.07)
                  <Button onClick={register} disabled={busy}>{busy ? "กำลังลงทะเบียน…" : "ลงทะเบียนกิจกรรมนี้"}</Button>
                )}
                <div aria-live="polite">{result && <Alert tone={result.tone} title={result.title}>{result.text}</Alert>}</div>
              </>
            ) : (
              // SRS 2.3: only students register; staff see the page read-only
              <p className="text-sm text-muted-foreground">การลงทะเบียนเปิดให้เฉพาะนักศึกษา บทบาทของคุณดูรายละเอียดได้อย่างเดียว</p>
            )}
            {activity.canRecord && (
              <Link href={`/organizer/attendance?activity=${activity.id}`} className={buttonVariants({ variant: "outline" })}>บันทึกการเข้าร่วม</Link>
            )}
            {account.ref === activity.organizerRef && (
              <Link href={`/organizer/activities/${activity.id}/edit`} className={buttonVariants({ variant: "outline" })}>แก้ไขกิจกรรมนี้</Link>
            )}
          </Card>
          {ticket && <div className="mt-4"><ETicket activity={activity} ticket={ticket} /></div>}
        </aside>
      </div>
    </>
  );
}

function CheckIn({ d }: { d?: Ticket["days"][number] }) {
  if (!d || d.status === "pending") return <Badge>ยังไม่เช็กอิน</Badge>;
  if (!d.attended) return <Badge>ไม่เข้าร่วม</Badge>;
  return <Badge tone="ok">{d.source === "scan" ? `เช็กอินแล้ว ${d.recordedAt}` : "บันทึกเข้าร่วมแล้ว"}</Badge>;
}
