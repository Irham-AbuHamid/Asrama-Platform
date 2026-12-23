export const BANGKOK_TZ = "Asia/Bangkok";

const THAI_MONTHS_SHORT = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
];

const THAI_MONTHS_FULL = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม",
];

/**
 * Returns current date parts in Asia/Bangkok timezone.
 */
export function getBangkokDateParts(date: Date = new Date()): {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  second: number; // 0-59
} {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: BANGKOK_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);

  const hour = get("hour");
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: hour === 24 ? 0 : hour,
    minute: get("minute"),
    second: get("second"),
  };
}

/**
 * Returns ISO date string (YYYY-MM-DD) in Asia/Bangkok timezone.
 */
export function getBangkokDateISO(date: Date = new Date()): string {
  const { year, month, day } = getBangkokDateParts(date);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Formats a date or YYYY-MM-DD string in Thai Buddhist Era (พ.ศ.).
 * Example: "24 ธ.ค. 2569" or "24 ธันวาคม 2569"
 */
export function formatThaiDate(
  input: Date | string | null | undefined,
  options: { fullMonth?: boolean } = {}
): string {
  if (!input) return "-";

  let year: number;
  let month: number;
  let day: number;

  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    const [y, m, d] = input.trim().split("-").map(Number);
    year = y;
    month = m;
    day = d;
  } else {
    const date = typeof input === "string" ? new Date(input) : input;
    if (Number.isNaN(date.getTime())) return "-";
    const parts = getBangkokDateParts(date);
    year = parts.year;
    month = parts.month;
    day = parts.day;
  }

  const beYear = year + 543;
  const monthName = options.fullMonth
    ? THAI_MONTHS_FULL[month - 1]
    : THAI_MONTHS_SHORT[month - 1];

  return `${day} ${monthName} ${beYear}`;
}

/**
 * Formats a Date/ISO timestamp as 24-hour time in Asia/Bangkok (e.g. "20:15 น.").
 */
export function formatThaiTime(
  input: Date | string | null | undefined,
  withSuffix = true
): string {
  if (!input) return "-";
  const date = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return "-";
  const { hour, minute } = getBangkokDateParts(date);
  const hhmm = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  return withSuffix ? `${hhmm} น.` : hhmm;
}

/**
 * Formats full Thai date + 24-hour time in Asia/Bangkok.
 * Example: "24 ธ.ค. 2569 20:15 น."
 */
export function formatThaiDateTime(
  input: Date | string | null | undefined
): string {
  if (!input) return "-";
  const date = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return "-";
  return `${formatThaiDate(date)} ${formatThaiTime(date)}`;
}

export type AttendanceWindowState =
  | "before_open"
  | "open"
  | "late"
  | "cutoff_passed";

/**
 * Evaluates the nightly attendance window in Asia/Bangkok:
 * - Before 20:00 -> before_open
 * - 20:00 - 21:59 -> open
 * - 22:00 - 22:59 -> late
 * - >= 23:00 -> cutoff_passed (auto-absent rollover)
 */
export function getAttendanceWindowState(
  now: Date = new Date()
): AttendanceWindowState {
  const { hour } = getBangkokDateParts(now);
  if (hour < 20) return "before_open";
  if (hour < 22) return "open";
  if (hour < 23) return "late";
  return "cutoff_passed";
}

export function getAttendanceWindowLabel(state: AttendanceWindowState): {
  label: string;
  description: string;
  tone: "muted" | "success" | "warning" | "danger";
} {
  switch (state) {
    case "before_open":
      return {
        label: "ยังไม่ถึงเวลาเช็คชื่อ",
        description: "ช่วงเวลาเช็คชื่อปกติ 20:00 - 22:00 น.",
        tone: "muted",
      };
    case "open":
      return {
        label: "เปิดรับเช็คชื่อปกติ",
        description: "เช็คชื่อได้จนถึง 22:00 น. (ปิดอัตโนมัติ 23:00 น.)",
        tone: "success",
      };
    case "late":
      return {
        label: "ช่วงเช็คชื่อล่าช้า",
        description: "บันทึกหลัง 22:00 น. จะถูกระบุสถานะส่งช้า",
        tone: "warning",
      };
    case "cutoff_passed":
      return {
        label: "เลยกำหนดปิดรอบ 23:00 น.",
        description: "ระบบจะปิดรอบและบันทึกนักเรียนที่ยังไม่เช็คชื่อเป็นขาด",
        tone: "danger",
      };
  }
}

/**
 * Checks whether two timestamp ranges overlap ([start, end) exclusive end).
 */
export function doDateRangesOverlap(
  startA: Date | string,
  endA: Date | string,
  startB: Date | string,
  endB: Date | string
): boolean {
  const a1 = new Date(startA).getTime();
  const a2 = new Date(endA).getTime();
  const b1 = new Date(startB).getTime();
  const b2 = new Date(endB).getTime();
  return a1 < b2 && b1 < a2;
}
