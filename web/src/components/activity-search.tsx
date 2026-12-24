"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectClass } from "@/lib/utils";

const MONTHS = Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat("th-TH", { month: "long", timeZone: "UTC" }).format(Date.UTC(2026, i, 1)));
const EMPTY = { q: "", day: "", month: "", year: "" };

// P5-FR01.08: any mix of name, day, month and year. The year is typed as พ.ศ.; the API takes ค.ศ.
// onSearch gets the query string and returns an error message, or "" when the list was loaded.
export function ActivitySearch({ onSearch, children }: { onSearch: (query: string) => Promise<string>; children?: React.ReactNode }) {
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  async function search(f: typeof form) {
    if (f.year && !(Number(f.year) >= 2543 && Number(f.year) <= 2643)) return setError("ปีต้องเป็น พ.ศ. 2543–2643");
    const values = { ...f, q: f.q.trim(), year: f.year && String(Number(f.year) - 543) };
    setError(await onSearch(String(new URLSearchParams(Object.entries(values).filter(([, v]) => v)))));
  }

  return (
    <Card className="mb-4 p-4">
      <form role="search" onSubmit={(e) => { e.preventDefault(); search(form); }} className="grid grid-cols-2 items-end gap-3 md:grid-cols-[2fr_6rem_9rem_7rem_auto]">
        <div className="col-span-2 flex flex-col gap-1.5 md:col-span-1">
          <Label htmlFor="q">ชื่อกิจกรรม</Label>
          <Input id="q" type="search" maxLength={100} value={form.q} onChange={set("q")} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="s-day">วันที่</Label>
          <select id="s-day" className={selectClass} value={form.day} onChange={set("day")}>
            <option value="">ทุกวัน</option>
            {Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="s-month">เดือน</Label>
          <select id="s-month" className={selectClass} value={form.month} onChange={set("month")}>
            <option value="">ทุกเดือน</option>
            {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="s-year">ปี (พ.ศ.)</Label>
          <Input id="s-year" inputMode="numeric" placeholder="เช่น 2570" maxLength={4} value={form.year} onChange={set("year")} />
        </div>
        <div className="flex gap-2">
          <Button type="submit">ค้นหา</Button>
          <Button type="button" variant="outline" onClick={() => { setForm(EMPTY); search(EMPTY); }}>ล้าง</Button>
        </div>
      </form>
      {error && <Alert tone="no" title={error} className="mt-3" />}
      {children}
    </Card>
  );
}
