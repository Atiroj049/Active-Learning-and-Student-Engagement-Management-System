import { Badge } from "@/components/ui/badge";
import type { ReflectionAnswer } from "@/lib/api";

// P5-FR04.06
export function ReflectionStatus({ status }: { status?: ReflectionAnswer["status"] }) {
  return status === "submitted" ? <Badge tone="ok">ส่งแล้ว</Badge> : <Badge tone="warn">ยังไม่ได้ส่ง</Badge>;
}
