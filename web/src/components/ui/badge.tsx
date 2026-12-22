import * as React from "react";
import { cn } from "@/lib/utils";

const tones = {
  default: "bg-secondary border-border text-foreground",
  ok: "bg-[#ecfdf3] border-[#bbf7d0] text-ok",
  warn: "bg-[#fff7ed] border-[#fed7aa] text-warn",
  no: "bg-[#fef2f2] border-[#fecaca] text-destructive",
};

export function Badge({ tone = "default", className, ...props }: React.ComponentProps<"span"> & { tone?: keyof typeof tones }) {
  return <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-[13px] font-semibold", tones[tone], className)} {...props} />;
}
