import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";

// Suspense lets the URL-dependent client shell stream in after the static prerender (cacheComponents)
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<main className="flex-1 p-6 text-muted-foreground">กำลังโหลด…</main>}>
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
