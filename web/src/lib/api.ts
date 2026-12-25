export type Role = "student" | "organizer" | "recorder";
export type Account = { ref: string; displayName: string; role: Role; privacyNoticeAcknowledged: boolean; canImport: boolean };

export const ROLE_LABEL: Record<Role, string> = {
  student: "นักศึกษา",
  organizer: "ผู้จัดกิจกรรม",
  recorder: "ผู้บันทึกการเข้าร่วม",
};

export type ActivitySummary = {
  id: number; name: string; activityType: string; location: string; countsHours: boolean;
  capacity: number | null; registrationOpen: boolean; organizerRef: string;
  firstDay: string | null; lastDay: string | null; dayCount: number; maxHoursPerDay: number | null;
  startsAt: string | null; endsAt: string | null; registeredCount: number; pendingCount: number;
  pinned?: boolean; // students only
  latestReport?: { version: number; status: ReportStatus } | null; // the organizer's own activities only
};
export type ActivityDay = { day: string; startsAt: string; endsAt: string; maxHours: number | null };
export type Outcome = { kind: "PLO" | "CLO"; code: string; version: string; courseCode: string | null };
export type Activity = {
  id: number; organizerRef: string; organizerName: string; name: string; goal: string; description: string | null; posterAlt: string | null; activityType: string;
  location: string; needsApproval: boolean; approvalRef: string | null; unitActivityCode: string | null;
  countsHours: boolean; hoursCriteriaSource: string | null; capacity: number | null; registrationOpen: boolean;
  registeredCount: number; registered: boolean; canRecord: boolean; days: ActivityDay[]; outcomes: Outcome[];
  personalDataDeletedAt: string | null;
};
// One row per (activity, student, activity day): no saved row yet = รอตรวจสอบ (pending)
export type AttendanceRow = {
  studentRef: string; displayName: string; attended: boolean | null; evidence: string | null;
  hours: number | null; status: "pending" | "verified"; source: "manual" | "scan" | null;
};
export type Ticket = {
  token: string; studentRef: string; displayName: string;
  days: { day: string; attended: boolean | null; source: "manual" | "scan" | null; recordedAt: string | null; status: "pending" | "verified" }[];
};
export type ScanResult = { result: "checked_in" | "duplicate"; studentRef: string; displayName: string; hours: number; recordedAt: string };
export type AttendanceSheet = { day: string; maxHours: number | null; countsHours: boolean; rows: AttendanceRow[] };
export type MyHours = {
  from: string; to: string;
  totalHours: number; pendingCount: number;
  rows: { activityId: number; activityName: string; countsHours: boolean; day: string; attended: boolean | null; hours: number | null; status: "pending" | "verified" }[];
};
export type EvidenceFile = {
  id: number; activityId: number; name: string; mimeType: string; size: number; version: number;
  sha256: string; note: string | null; uploadedBy: string; uploadedAt: string;
};
export type ReflectionAnswer = {
  studentRef: string; displayName: string; status: "submitted" | "not_submitted";
  questionSetVersion: number | null; answers: string[] | null; updatedAt: string | null;
};
// myAnswer: only for students; null = not recorded as attending, so not allowed to answer
export type ReflectionForm = { questionSetVersion: number; questions: string[]; opensAt: string; closesAt: string; open: boolean; myAnswer?: ReflectionAnswer | null };
export type ActivityOutcome = { result: string; improvement: string; reflectionSummary: string | null };
// null = not known yet, shown as "ยังไม่มีข้อมูล" and never as 0 (P5-FR05.05)
export type ActivityTotals = {
  activityId: number; countsHours: boolean; registeredCount: number; attendedCount: number | null; reflectionCount: number | null;
  pendingCount: number; totalVerifiedHours: number | null; outcome: ActivityOutcome | null;
};
export type ReportStatus = "draft" | "certified" | "exported";
export const REPORT_STATUS: Record<ReportStatus, string> = { draft: "ร่าง", certified: "ตรวจรับรองแล้ว", exported: "ส่งออกแล้ว" }; // same words as the PDF
export type Report = {
  id: number; activityId: number; version: number; status: ReportStatus; dataAsOf: string;
  certifiedByName: string | null; certifiedAt: string | null; exportedAt: string | null;
  pack: { batchId: string; channel: "push" | "file"; status: "pending" | "sent" | "failed"; lastError: string | null } | null;
  snapshot: {
    activity: Pick<Activity, "name" | "goal" | "activityType" | "location" | "organizerName" | "approvalRef" | "unitActivityCode" | "countsHours" | "hoursCriteriaSource" | "capacity" | "days" | "outcomes">;
    totals: Omit<ActivityTotals, "activityId" | "countsHours" | "outcome">;
    outcome: ActivityOutcome | null;
    evidence: Pick<EvidenceFile, "id" | "name" | "version" | "mimeType" | "size">[];
  };
};
export type Registration = { studentRef: string; displayName: string; registeredAt: string };
type AttendanceValue = { attended: boolean; evidence: string; hours: number };
export type AttendanceChange = {
  studentRef: string; displayName: string; day: string; old: AttendanceValue; new: AttendanceValue;
  reason: string; changedBy: string; changedByName: string; changedAt: string;
};
export type HoursSummary = { from: string; to: string; students: { studentRef: string; displayName: string; verifiedHours: number | null; pendingCount: number }[] };
export type PrivacyNotice = { version: string; effectiveDate: string; content: string; acknowledged: boolean; acknowledgedAt: string | null };
export type ImportReceipt = {
  import_batch_id: string; batch_id: string; source_system: string; interface_id: string; status: "preview" | "committed" | "rejected"; checksum: string;
  received_at: string; committed_at: string | null; accepted_count: number; rejected_count: number;
  errors: PartnerRowError[];
  sample: { kind: string; code: string; version: string; label: string; parent_code: string | null; valid_from: string | null; valid_to: string | null }[];
};
export type PartnerRowError = { row?: number; field?: string; message: string };
export type ApiError = { message?: string; errors?: Record<string, string> };
export type RecorderGrant = { accountRef: string; displayName: string; grantedBy: string; grantedAt: string };
export const isFull = (a: { capacity: number | null; registeredCount: number }) => a.capacity !== null && a.registeredCount >= a.capacity;
export type Reference = {
  version: string;
  activityTypes: { code: string; label: string }[];
  plos: { code: string; label: string }[];
  courses: { code: string; label: string; clos: { code: string; label: string }[] }[];
  terms: { academicYear: string; term: string; startsOn: string; endsOn: string }[];
};

// AppShell sets this while a page is open: it asks for the password on top of the page, so nothing typed there is lost
let signInAgain: (() => Promise<void>) | null = null;
export const onSessionExpired = (ask: typeof signInAgain) => { signInAgain = ask; };
export const DATA_CHANGED = "p5:data-changed"; // window event after every successful write

// Same-origin call to the Express API (ADR-01). A 401 means the API did nothing, so the same call is sent again after signing in.
export async function api<T>(path: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch(`/api/v1${path}`, {
    ...init,
    // the browser writes the multipart boundary for FormData itself
    headers: init?.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json", ...init.headers } : init?.headers,
  });
  if (res.status === 401) {
    if (signInAgain && !path.startsWith("/auth/")) {
      await signInAgain();
      return api(path, init);
    }
    window.location.replace("/login");
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (data?.code === "PRIVACY_NOTICE_REQUIRED") window.location.reload(); // a new version came out: AppShell shows it
  if (res.ok && init?.method && !path.startsWith("/auth/")) window.dispatchEvent(new Event(DATA_CHANGED));
  return { ok: res.ok, status: res.status, data: data as T };
}

const thaiDate = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const thaiDateTime = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
const thaiDay = new Intl.DateTimeFormat("th-TH", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const formatDate = (iso: string) => thaiDate.format(new Date(`${iso}T00:00:00Z`));
export const formatDateTime = (iso: string) => thaiDateTime.format(new Date(iso));
export const formatDayLong = (iso: string) => thaiDay.format(new Date(`${iso}T00:00:00Z`));
export const formatSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
export function formatRange(first: string | null, last: string | null) {
  if (!first) return "—";
  return first === last ? formatDate(first) : `${formatDate(first)} – ${formatDate(last!)}`;
}
