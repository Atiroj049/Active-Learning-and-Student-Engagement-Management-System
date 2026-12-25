"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, type Reference } from "@/lib/api";
import { selectClass } from "@/lib/utils";

export type Range = { from: string; to: string };

// P5-FR05.03: a term, or any two dates. The parent loads again on every change.
export function RangePicker({ range, onChange, error }: { range: Range; onChange: (range: Range) => void; error?: string }) {
  const [terms, setTerms] = useState<Reference["terms"]>([]);
  useEffect(() => { api<Reference>("/reference").then((r) => r.ok && setTerms(r.data.terms)).catch(() => {}); }, []);
  const term = terms.findIndex((t) => t.startsOn === range.from && t.endsOn === range.to);

  return (
    <Card className="mb-4 p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="term">ภาคการศึกษา</Label>
          <select id="term" className={selectClass} value={term} onChange={(e) => { const t = terms[Number(e.target.value)]; if (t) onChange({ from: t.startsOn, to: t.endsOn }); }}>
            {term < 0 && <option value={-1}>กำหนดช่วงวันเอง</option>}
            {terms.map((t, i) => <option key={`${t.academicYear}/${t.term}`} value={i}>{t.term}/{t.academicYear.replace(/^AY/, "")}</option>)}
          </select>
        </div>
        {([["from", "ตั้งแต่วันที่"], ["to", "ถึงวันที่"]] as const).map(([key, label]) => (
          <div key={key} className="flex flex-col gap-1.5">
            <Label htmlFor={key}>{label}</Label>
            <Input id={key} type="date" value={range[key]} aria-invalid={!!error || undefined} aria-describedby={error ? "range-err" : undefined}
              onChange={(e) => e.target.value && onChange({ ...range, [key]: e.target.value })} />
          </div>
        ))}
      </div>
      {error && <p id="range-err" role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    </Card>
  );
}
