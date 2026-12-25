"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LoginForm } from "@/components/login-form";
import { PrivacyNoticeCard } from "@/components/privacy-notice";
import { api, DATA_CHANGED, formatDate, onSessionExpired, ROLE_LABEL, type Account, type ActivitySummary, type Role } from "@/lib/api";
import { cn } from "@/lib/utils";

const AccountContext = createContext<Account | null>(null);
export const useAccount = () => useContext(AccountContext)!;

// Icons drawn inline (lucide paths) so no new dependency is needed
const ICON = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
  clip: <><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/></>,
  list: <><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></>,
  hist: <><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/></>,
  sum: <><path d="M3 3v18h18"/><path d="M7 16v-5M12 16V8M17 16v-3"/></>,
  imp: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></>,
  out: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></>,
};
type Item = { href: string; label: string; short: string; icon: keyof typeof ICON };
function Icon({ name }: { name: keyof typeof ICON }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICON[name]}</svg>;
}

const RECORD: Item = { href: "/organizer/attendance", label: "บันทึกการเข้าร่วม", short: "บันทึก", icon: "clip" };
const IMPORT: Item = { href: "/organizer/import", label: "นำเข้าข้อมูลอ้างอิง", short: "นำเข้า", icon: "imp" };
const LIST: Item = { href: "/activities", label: "รายการกิจกรรม", short: "กิจกรรม", icon: "list" };
const MENU: Record<Role, Item[]> = {
  student: [LIST, { href: "/my-hours", label: "ประวัติชั่วโมงของฉัน", short: "ชั่วโมง", icon: "hist" }],
  organizer: [{ href: "/organizer/activities", label: "กิจกรรมของฉัน", short: "ของฉัน", icon: "grid" }, RECORD,
    { href: "/organizer/hours", label: "สรุปชั่วโมง", short: "สรุป", icon: "sum" }, LIST],
  recorder: [RECORD, LIST],
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [account, setAccount] = useState<Account | null>(null);
  const [recording, setRecording] = useState<ActivitySummary[]>([]);
  const [pinned, setPinned] = useState<ActivitySummary[]>([]);

  const [logoutFailed, setLogoutFailed] = useState(false);
  const [down, setDown] = useState(false);
  useEffect(() => {
    // 401 already goes to /login inside api(); anything else (API down, 5xx) must not leave "กำลังโหลด…" forever
    api<Account>("/auth/me").then((r) => (r.ok ? setAccount(r.data) : r.status !== 401 && setDown(true))).catch(() => setDown(true));
  }, [router]);

  // Side panel: activities this account records (own or delegated, P5-FR03.09); a student also sees pinned ones (CR-17)
  const ready = account?.privacyNoticeAcknowledged;
  const role = account?.role;
  useEffect(() => {
    if (!ready) return;
    const load = () => {
      api<ActivitySummary[]>("/activities?recording=1").then((r) => setRecording(r.ok ? r.data : [])).catch(() => {});
      if (role === "student") api<ActivitySummary[]>("/activities").then((r) => setPinned(r.ok ? r.data.filter((a) => a.pinned) : [])).catch(() => {});
    };
    load();
    let wait: ReturnType<typeof setTimeout>;
    const changed = () => { clearTimeout(wait); wait = setTimeout(load, 300); }; // saving many rows reloads the panel once
    window.addEventListener(DATA_CHANGED, changed);
    return () => { clearTimeout(wait); window.removeEventListener(DATA_CHANGED, changed); };
  }, [ready, role, pathname]);

  // Session ran out with a page open: ask for the password here, then api() sends the waiting calls again
  const [expired, setExpired] = useState<{ done: () => void } | null>(null);
  const signedInAs = account?.ref;
  useEffect(() => {
    if (!signedInAs) return;
    let waiting: Promise<void> | null = null;
    onSessionExpired(() => waiting ??= new Promise((resolve) => setExpired({ done: () => { waiting = null; setExpired(null); resolve(); } })));
    return () => onSessionExpired(null);
  }, [signedInAs]);

  async function logout() {
    const r = await api("/auth/logout", { method: "POST" }).catch(() => null);
    if (!r?.ok) return setLogoutFailed(true); // the session is still open, say so
    setAccount(null);
    router.replace("/login");
  }

  if (!account) return (
    <main className="flex-1 p-6 text-muted-foreground">
      {down ? <Alert tone="no" title="เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่อีกครั้ง"><Button size="sm" variant="outline" className="mt-2" onClick={() => location.reload()}>ลองใหม่</Button></Alert> : "กำลังโหลด…"}
    </main>
  );

  const menu = [...MENU[account.role], ...(account.role === "student" && recording.length ? [RECORD] : []), ...(account.canImport ? [IMPORT] : [])];
  const pending = recording.some((a) => a.pendingCount > 0);
  const organizer = account.role === "organizer";
  const panel = account.role === "student"
    ? [{ title: "ปักหมุดไว้", empty: "กดปักหมุดในรายการกิจกรรม เพื่อให้กลับมาดูได้เร็ว", rows: pinned.map((a) => ({ a, href: `/activities/${a.id}`, note: a.firstDay ? formatDate(a.firstDay) : "" })) },
       ...(recording.length ? [{ title: "ได้รับมอบหมายให้บันทึก", empty: "", rows: recording.map((a) => ({ a, href: `/organizer/attendance?activity=${a.id}`, note: a.pendingCount ? `รอ ${a.pendingCount}` : "" })) }] : [])]
    : [{ title: organizer ? "กิจกรรมของฉัน" : "กิจกรรมที่บันทึกได้", empty: "ยังไม่มีกิจกรรม",
         rows: recording.map((a) => ({ a, href: organizer && a.organizerRef === account.ref ? `/organizer/activities/${a.id}/summary` : `/organizer/attendance?activity=${a.id}`, note: a.pendingCount ? `รอ ${a.pendingCount}` : `${a.registeredCount} คน` })) }];
  // Pages a student or recorder must not see; the API refuses their data too, this only avoids an empty organizer page
  const organizerOnly = !organizer && /^\/organizer\/(activities|hours|reports)/.test(pathname);
  const current = pathname.match(/\/(\d+)(\/|$)/)?.[1] ?? params.get("activity");
  const initials = account.displayName.replace(/^อ\.\s*/, "").split(/\s+/).slice(0, 2).map((w) => w[0]).join("");
  const navLink = (m: Item, mobile = false) => {
    const active = pathname.startsWith(m.href);
    return (
      <Link key={m.href} href={m.href} aria-current={active ? "page" : undefined} aria-label={m.label} title={m.label}
        className={cn("relative flex flex-col items-center gap-0.5 rounded-[18px] text-[11.5px] leading-tight transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white",
          mobile ? "min-w-14 flex-1 rounded-full py-1.5" : "w-14 py-2",
          active ? "bg-white font-semibold text-primary" : "text-[#C9D6E8] hover:bg-white/10 hover:text-white")}>
        <Icon name={m.icon} />{m.short}
        {m === RECORD && pending && <span className="absolute right-3 top-1.5 size-2 rounded-full bg-pending ring-2 ring-primary" aria-hidden="true" />}
      </Link>
    );
  };

  return (
    <AccountContext.Provider value={account}>
      <div className="flex flex-1 gap-3.5 md:p-4 print:block print:p-0">
        {/* Floating icon rail (desktop/tablet) */}
        <div className="sticky top-4 hidden h-[calc(100vh-2rem)] w-[68px] shrink-0 flex-col items-center gap-2.5 md:flex print:hidden">
          <nav aria-label="เมนูหลัก" className="flex w-[68px] short:rounded-[34px] short:overflow-y-auto flex-col items-center gap-1.5 rounded-full bg-primary px-0 pb-3.5 pt-2.5 shadow-[0_10px_28px_#1e3a5f40]">
            <span className="mb-1.5 grid short:hidden size-10 place-items-center rounded-full bg-white text-[13px] font-bold text-primary" aria-hidden="true">SE</span>
            {ready && menu.map((m) => navLink(m))}
          </nav>
          <div className="flex-1 short:hidden" />
          <button onClick={logout} aria-label="ออกจากระบบ" title="ออกจากระบบ"
            className="grid short:hidden size-[52px] place-items-center rounded-full bg-primary text-white shadow-[0_6px_16px_#1e3a5f40] transition-transform duration-150 ease-out hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
            <Icon name="out" />
          </button>
        </div>
        {/* Activity panel (large screens) */}
        <aside aria-label="กิจกรรม" className="sticky top-4 hidden h-[calc(100vh-2rem)] w-[236px] shrink-0 flex-col gap-0.5 rounded-[22px] bg-[#F8FAFC] px-3 py-4 lg:flex print:hidden">
          <div className="mb-2 border-b px-2 pb-4">
            <p className="text-sm font-semibold leading-snug">ระบบกิจกรรมการเรียนรู้เชิงรุก</p>
            <p className="text-xs text-muted-foreground">หลักสูตรวิศวกรรมซอฟต์แวร์</p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {ready && panel.map((g) => (
              <section key={g.title}>
                <h2 className="px-2.5 pb-1.5 pt-2.5 text-xs font-semibold text-muted-foreground">{g.title}{g.rows.length > 0 && ` · ${g.rows.length}`}</h2>
                {g.rows.length === 0 && <p className="px-2.5 text-xs text-muted-foreground">{g.empty}</p>}
                {g.rows.map(({ a, href, note }) => (
                  <Link key={href} href={href} aria-current={current === String(a.id) ? "page" : undefined}
                    className={cn("flex items-center gap-2 rounded-xl px-2.5 py-2 text-sm transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      current === String(a.id) ? "bg-white font-semibold shadow-[0_1px_3px_#0f172a14]" : "text-[#334155] hover:bg-white/70")}>
                    <span className="min-w-0 flex-1 truncate" title={a.name}>{a.name}</span>
                    <span className={cn("shrink-0 text-xs", note.startsWith("รอ") ? "font-semibold text-warn" : "text-muted-foreground")}>{note}</span>
                  </Link>
                ))}
              </section>
            ))}
          </div>
          {ready && <Link href="/privacy" className="px-2.5 py-2 text-xs text-muted-foreground underline">ประกาศความเป็นส่วนตัว</Link>}
          <div className="flex items-center gap-2.5 rounded-2xl bg-white px-3 py-2.5 shadow-[0_1px_3px_#0f172a14]">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-[13px] font-bold text-primary" aria-hidden="true">{initials}</span>
            <div className="min-w-0"><p className="truncate text-sm font-semibold leading-tight">{account.displayName}</p><p className="text-xs text-muted-foreground">{ROLE_LABEL[account.role]}</p></div>
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Mobile/tablet top bar: name + logout (the rail and panel are hidden there) */}
          <header className="flex items-center justify-between gap-3 px-4 pt-4 lg:hidden print:hidden">
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-full bg-primary text-[13px] font-bold text-white" aria-hidden="true">SE</span>
              <div><p className="text-sm font-semibold leading-tight">กิจกรรมเชิงรุก</p><p className="text-xs text-muted-foreground">{account.displayName} · {ROLE_LABEL[account.role]}</p></div>
            </div>
            <Button variant="outline" size="sm" onClick={logout} className="md:hidden short:inline-flex">ออกจากระบบ</Button>
          </header>
          <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 py-6 pb-28 md:pb-6 lg:px-2 lg:py-2 print:p-0">
            {logoutFailed && <Alert tone="no" title="ออกจากระบบไม่สำเร็จ คุณยังอยู่ในระบบ กรุณาลองใหม่" className="mb-4" />}
            {/* DR-07: nothing else opens before the current notice is acknowledged */}
            {ready ? (organizerOnly ? <Alert tone="no" title="หน้านี้สำหรับผู้จัดกิจกรรมเท่านั้น"><Link href={menu[0].href} className="underline">กลับไปหน้า{menu[0].label}</Link></Alert> : children) : <PrivacyNoticeCard onAcknowledged={() => setAccount({ ...account, privacyNoticeAcknowledged: true })} />}
          </main>
          {ready && <footer className="px-4 pb-28 text-sm text-muted-foreground md:pb-6 lg:hidden print:hidden"><Link href="/privacy" className="underline">ประกาศความเป็นส่วนตัว</Link></footer>}
        </div>
      </div>
      {expired && <SessionDialog accountRef={account.ref} onDone={expired.done} />}
      {/* Floating bottom nav (phones) */}
      {ready && <nav aria-label="เมนูหลัก" className="fixed inset-x-4 bottom-4 z-40 flex gap-1 rounded-full bg-primary p-1.5 shadow-[0_8px_24px_#1e3a5f55] md:hidden print:hidden">
        {menu.map((m) => navLink(m, true))}
      </nav>}
    </AccountContext.Provider>
  );
}

function SessionDialog({ accountRef, onDone }: { accountRef: string; onDone: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current!.showModal(); document.getElementById("password")?.focus(); }, []);
  return (
    // No way to dismiss it: the page behind needs a session. Esc twice closes a <dialog> anyway, so open it again.
    <dialog ref={ref} onCancel={(e) => e.preventDefault()} onClose={(e) => e.currentTarget.showModal()} aria-labelledby="session-title"
      className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-[20px] bg-card p-6 text-card-foreground shadow-[0_12px_40px_#0f172a33] backdrop:bg-[#0f172a]/40">
      <h2 id="session-title" className="text-lg font-semibold">หมดเวลาเข้าใช้งาน</h2>
      <p className="mb-4 text-sm text-muted-foreground">ข้อมูลที่กรอกไว้ยังอยู่ กรุณาเข้าสู่ระบบอีกครั้งเพื่อทำงานต่อ</p>
      <LoginForm fixedRef={accountRef} onDone={onDone} />
      <button type="button" onClick={() => location.assign("/login")} className="mt-4 text-sm text-muted-foreground underline">ใช้บัญชีอื่น (ข้อมูลที่กรอกไว้จะหาย)</button>
    </dialog>
  );
}

export function PageTitle({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight">{title}</h1>
        {sub && <p className="text-sm text-muted-foreground">{sub}</p>}
      </div>
      {children}
    </div>
  );
}
