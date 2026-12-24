const MONTHS = [["มกราคม", "มค"], ["กุมภาพันธ์", "กพ"], ["มีนาคม", "มีค"], ["เมษายน", "เมย"], ["พฤษภาคม", "พค"], ["มิถุนายน", "มิย"],
  ["กรกฎาคม", "กค"], ["สิงหาคม", "สค"], ["กันยายน", "กย"], ["ตุลาคม", "ตค"], ["พฤศจิกายน", "พย"], ["ธันวาคม", "ธค"]];

type DateParts = { day?: number; month?: number; year?: number };

// 15, 15/1, 15/1/2570, 1/2570, 2570, มกราคม, 15 ม.ค. 2570; the year in พ.ศ. or ค.ศ., returned in ค.ศ. Null when any part is not a date.
function dateOf(text: string): DateParts | null {
  const date: DateParts = {}, small: number[] = [];
  const parts = (text.match(/\d+|[^\d\s/-]+/g) ?? []).map((p) => p.replaceAll(".", "")).filter(Boolean);
  for (const p of parts) {
    const n = /^\d+$/.test(p) ? Number(p) : NaN, month = MONTHS.findIndex((names) => names.includes(p)) + 1;
    if (month && !date.month) date.month = month;
    else if (n >= 1 && n <= 31) small.push(n);
    else if (!date.year && n >= 2000 && n <= 2100) date.year = n;
    else if (!date.year && n >= 2543 && n <= 2643) date.year = n - 543;
    else return null;
  }
  // One number beside a year is the month (1/2570); otherwise the day comes first
  if (!date.month && (small.length === 2 || (small.length === 1 && date.year))) date.month = small.pop();
  if (small.length) date.day = small.shift();
  return !parts.length || small.length || (date.month ?? 1) > 12 ? null : date;
}

// The date at the end of the typed text, and the words before it: "ค่าย ม.ค. 2570" is ค่าย in January 2027
export function typedDate(q: string): { words: string; date: DateParts } | null {
  const words = q.trim().split(/\s+/);
  for (let i = 0; i < words.length; i++) {
    const date = dateOf(words.slice(i).join(" "));
    if (date) return { words: words.slice(0, i).join(" "), date };
  }
  return null;
}
