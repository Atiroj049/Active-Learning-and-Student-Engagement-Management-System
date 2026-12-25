"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// fixedRef: signing in again to the same account when the session ran out (AppShell)
export function LoginForm({ fixedRef, onDone }: { fixedRef?: string; onDone: () => void }) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError("");
    const form = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ref: form.get("ref"), password: form.get("password") }),
      });
      if (res.ok) return onDone();
      setError((await res.json().catch(() => null))?.message ?? "เข้าสู่ระบบไม่สำเร็จ");
    } catch {
      setError("เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่");
    }
    setPending(false);
  }

  return (
    // method="post": if the form is sent before the script runs, the password must never end up in the URL
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="ref">รหัสนักศึกษา / รหัสบุคลากร</Label>
        <Input id="ref" name="ref" autoComplete="username" required autoFocus={!fixedRef} defaultValue={fixedRef} readOnly={!!fixedRef} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">รหัสผ่าน</Label>
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">{error}</p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
      </Button>
    </form>
  );
}
