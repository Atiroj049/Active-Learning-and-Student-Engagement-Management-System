import * as React from "react";
import { cn } from "@/lib/utils";

const tones = {
  ok: "bg-[#f0fdf4] border-[#bbf7d0] text-ok",
  warn: "bg-[#fff7ed] border-[#fed7aa] text-warn",
  no: "bg-[#fef2f2] border-[#fecaca] text-destructive",
};

// ok is a polite status; warn/no interrupt (role=alert), as in the wireframe
export function Alert({ tone, title, children, className }: { tone: keyof typeof tones; title: string; children?: React.ReactNode; className?: string }) {
  return (
    <div role={tone === "ok" ? "status" : "alert"} className={cn("rounded-2xl border p-3 text-sm", tones[tone], className)}>
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-1">{children}</div>}
    </div>
  );
}
