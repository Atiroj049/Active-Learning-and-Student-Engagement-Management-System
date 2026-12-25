import * as React from "react";
import { cn } from "@/lib/utils";

const tones = {
  default: "bg-secondary text-foreground",
  ok: "bg-[#DDF5E6] text-ok",
  warn: "bg-[#FFE9D6] text-warn",
  no: "bg-[#FDE8E8] text-destructive",
};

export function Badge({ tone = "default", className, ...props }: React.ComponentProps<"span"> & { tone?: keyof typeof tones }) {
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-[13px] font-semibold", tones[tone], className)} {...props} />;
}
