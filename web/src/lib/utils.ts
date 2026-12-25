import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Native <select> styled like Input (no shadcn Select needed for plain lists)
export const selectClass = "h-10 w-full rounded-2xl border border-input bg-[#F7F9FC] px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive";
export const textareaClass = "min-h-24 w-full rounded-md border border-input bg-card px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive";

// CR-8 is deferred; must match ENABLE_ETICKET in api/.env
export const eticketEnabled = process.env.NEXT_PUBLIC_ENABLE_ETICKET === "true";
