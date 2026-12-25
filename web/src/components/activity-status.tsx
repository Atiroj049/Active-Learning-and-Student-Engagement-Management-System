import { Badge } from "@/components/ui/badge";
import { formatRange, isFull, type ActivitySummary, type Reference } from "@/lib/api";

export function StatusBadge({ open, full }: { open: boolean; full: boolean }) {
  if (!open) return <Badge>ปิดรับลงทะเบียน</Badge>;
  return full ? <Badge tone="warn">รับครบแล้ว</Badge> : <Badge tone="ok">เปิดรับลงทะเบียน</Badge>;
}

export const typeLabel = (ref: Reference | null, code: string) =>
  ref?.activityTypes.find((t) => t.code === code)?.label ?? code;

// The card head shared by the student list (01) and the organizer's own list (05); each page adds its own footer.
export function ActivityCardHead({ a, typeName }: { a: ActivitySummary; typeName: string }) {
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <StatusBadge open={a.registrationOpen} full={isFull(a)} />
        <Badge>{typeName}</Badge>
        {a.pinned && <Badge>★ ปักหมุดไว้</Badge>}
      </div>
      <h3 className="text-lg font-semibold">{a.name}</h3>
      <p className="text-sm text-muted-foreground">
        {formatRange(a.firstDay, a.lastDay)} · {a.startsAt}–{a.endsAt} · {a.location}
      </p>
      <p className="text-sm text-muted-foreground">
        {a.countsHours ? `นับชั่วโมง สูงสุด ${a.maxHoursPerDay} ชม./วัน · ${a.dayCount} วัน` : "ไม่นับชั่วโมง"}
      </p>
    </>
  );
}
