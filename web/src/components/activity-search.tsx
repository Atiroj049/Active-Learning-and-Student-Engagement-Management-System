"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, type ActivitySummary } from "@/lib/api";
import { typedDate } from "@/lib/search-date";

const has = (a: ActivitySummary, text: string) => `${a.name} ${a.location}`.toLowerCase().includes(text.toLowerCase());

// P5-FR01.08: one box for name, place and date. Text is filtered here; the API finds the date, because the list has only the first and last day.
export function useActivitySearch(items: ActivitySummary[] | null) {
  const [q, setQ] = useState("");
  const [byDate, setByDate] = useState<{ query: string; ids: number[]; failed?: boolean }>({ query: "", ids: [] });
  const typed = typedDate(q);
  const query = typed ? String(new URLSearchParams(Object.entries(typed.date).map(([k, v]) => [k, String(v)]))) : "";

  useEffect(() => {
    if (!query) return;
    let current = true;
    const wait = setTimeout(() => api<ActivitySummary[]>(`/activities?${query}`)
      .then((r) => (r.ok ? { query, ids: r.data.map((a) => a.id) } : { query, ids: [], failed: true }), () => ({ query, ids: [], failed: true }))
      .then((found) => { if (current) setByDate(found); }), 300);
    return () => { current = false; clearTimeout(wait); };
  }, [query]);

  const ready = byDate.query === query;
  return {
    found: (items ?? []).filter((a) => has(a, q.trim()) || (!!typed && ready && byDate.ids.includes(a.id) && has(a, typed.words))),
    searching: !!query && !ready,
    searchError: query && ready && byDate.failed ? "ค้นหาตามวันที่ไม่สำเร็จ กรุณาลองใหม่" : "",
    searchBox: (
      <div role="search" className="flex flex-col gap-1.5">
        <Label htmlFor="q">ค้นหากิจกรรม</Label>
        <Input id="q" type="search" maxLength={100} placeholder="ชื่อ สถานที่ หรือวันที่ เช่น 15/1/2570" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
    ),
  };
}
