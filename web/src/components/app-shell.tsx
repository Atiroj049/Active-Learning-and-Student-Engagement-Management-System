"use client";

import { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { PrivacyNoticeCard } from "@/components/privacy-notice";
import { api, ROLE_LABEL, type Account, type ActivitySummary, type Role } from "@/lib/api";
import { cn } from "@/lib/utils";

const AccountContext = createContext<Account | null>(null);
export const useAccount = () => useContext(AccountContext)!;

const RECORD = { href: "/organizer/attendance", label: "บันทึกการเข้าร่วม" };
const IMPORT = { href: "/organizer/import", label: "นำเข้าข้อมูลอ้างอิง" };
const MENU: Record<Role, { href: string; label: string }[]> = {
  student: [{ href: "/activities", label: "รายการกิจกรรม" }, { href: "/my-hours", label: "ประวัติชั่วโมงของฉัน" }],
  organizer: [
    { href: "/organizer/activities", label: "กิจกรรมของฉัน" },
    RECORD,
    { href: "/organizer/hours", label: "สรุปชั่วโมง" },
    { href: "/activities", label: "รายการกิจกรรม" },
  ],
  recorder: [RECORD, { href: "/activities", label: "รายการกิจกรรม" }],
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [account, setAccount] = useState<Account | null>(null);
  const [delegated, setDelegated] = useState(false);

  useEffect(() => {
    api<Account>("/auth/me").then((r) => r.ok && setAccount(r.data)).catch(() => router.replace("/login"));
  }, [router]);

  // A student gets the recording menu only while some organizer has granted it (P5-FR03.09)
  const isStudent = account?.role === "student" && account.privacyNoticeAcknowledged;
  useEffect(() => {
    if (isStudent) api<ActivitySummary[]>("/activities?recording=1").then((r) => setDelegated(r.ok && r.data.length > 0)).catch(() => {});
  }, [isStudent]);

  async function logout() {
    await api("/auth/logout", { method: "POST" });
    router.replace("/login");
  }

  if (!account) return <main className="flex-1 p-6 text-muted-foreground">กำลังโหลด…</main>;

  return (
    <AccountContext.Provider value={account}>
      <header className="border-b bg-card print:hidden">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-[17px] font-bold">ระบบกิจกรรมการเรียนรู้เชิงรุก</p>
            <p className="text-[13px] text-muted-foreground">หลักสูตรวิศวกรรมซอฟต์แวร์</p>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span>{account.displayName} · {ROLE_LABEL[account.role]}</span>
            <Button variant="outline" size="sm" onClick={logout}>ออกจากระบบ</Button>
          </div>
        </div>
        {account.privacyNoticeAcknowledged && <nav aria-label="เมนูหลัก" className="mx-auto flex max-w-[1120px] flex-wrap gap-x-6 px-4">
          {[...MENU[account.role], ...(delegated ? [RECORD] : []), ...(account.canImport ? [IMPORT] : [])].map((m) => {
            const active = pathname.startsWith(m.href);
            return (
              <Link key={m.href} href={m.href} aria-current={active ? "page" : undefined}
                className={cn("border-b-2 py-2 text-sm", active ? "border-primary font-semibold" : "border-transparent text-muted-foreground hover:text-foreground")}>
                {m.label}
              </Link>
            );
          })}
        </nav>}
      </header>
      <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 py-6 print:p-0">
        {/* DR-07: nothing else opens before the current notice is acknowledged */}
        {account.privacyNoticeAcknowledged ? children : <PrivacyNoticeCard onAcknowledged={() => setAccount({ ...account, privacyNoticeAcknowledged: true })} />}
      </main>
      {account.privacyNoticeAcknowledged && (
        <footer className="mx-auto w-full max-w-[1120px] px-4 pb-6 text-sm text-muted-foreground print:hidden">
          <Link href="/privacy" className="underline">ประกาศความเป็นส่วนตัว</Link>
        </footer>
      )}
    </AccountContext.Provider>
  );
}

export function PageTitle({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {sub && <p className="text-sm text-muted-foreground">{sub}</p>}
      </div>
      {children}
    </div>
  );
}
