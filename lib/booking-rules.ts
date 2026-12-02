export interface Room {
  id: string;
  name: string;
  capacity: number;
  location: string;
}

export interface PublicBookingDto {
  id: string;
  roomId: string;
  title: string;
  startAt: string;
  endAt: string;
  isMine: boolean;
}

export interface MyBookingDto {
  id: string;
  roomId: string;
  roomName: string;
  title: string;
  startAt: string;
  endAt: string;
  status: "active" | "cancelled";
  createdAt: string;
  cancelledAt: string | null;
}

export interface BookingInput {
  roomId: string;
  date: string;
  startTime: string;
  endTime: string;
  title: string;
}

export interface ValidatedSlot {
  roomId: string;
  title: string;
  startAtIso: string;
  endAtIso: string;
  durationMinutes: number;
}

export type ValidationResult =
  | { ok: true; value: ValidatedSlot }
  | { ok: false; error: string };

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const OPEN_MINUTES = 7 * 60;
const CLOSE_MINUTES = 21 * 60;
const MIN_DURATION_MINUTES = 30;
const MAX_DURATION_MINUTES = 180;
const MAX_TITLE_LENGTH = 120;

interface DateParts {
  year: number;
  month: number;
  day: number;
}

function parseDateParts(dateStr: string): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function parseTimeMinutes(timeStr: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(timeStr);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }
  return hours * 60 + minutes;
}

function toHoChiMinhDate(iso: string): Date {
  return new Date(new Date(iso).getTime() + VN_OFFSET_MS);
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Return YYYY-MM-DD in Asia/Ho_Chi_Minh (+07:00). */
export function getTodayHoChiMinh(now: Date = new Date()): string {
  const vn = new Date(now.getTime() + VN_OFFSET_MS);
  return `${vn.getUTCFullYear()}-${pad2(vn.getUTCMonth() + 1)}-${pad2(vn.getUTCDate())}`;
}

/** Convert a YYYY-MM-DD in +07:00 to [dayStartIso, dayEndIso) in UTC. */
export function getDayRangeUtc(
  dateStr: string,
): { dayStartIso: string; dayEndIso: string } | null {
  const parts = parseDateParts(dateStr);
  if (!parts) return null;
  const startMs =
    Date.UTC(parts.year, parts.month - 1, parts.day, 0, 0, 0) - VN_OFFSET_MS;
  const endMs = startMs + 24 * 60 * 60 * 1000;
  return {
    dayStartIso: new Date(startMs).toISOString(),
    dayEndIso: new Date(endMs).toISOString(),
  };
}

/** Format an ISO timestamp as HH:mm in Asia/Ho_Chi_Minh (+07:00). */
export function formatTimeHoChiMinh(iso: string): string {
  const vn = toHoChiMinhDate(iso);
  return `${pad2(vn.getUTCHours())}:${pad2(vn.getUTCMinutes())}`;
}

/** Format an ISO timestamp as YYYY-MM-DD in Asia/Ho_Chi_Minh (+07:00). */
export function formatDateHoChiMinh(iso: string): string {
  const vn = toHoChiMinhDate(iso);
  return `${vn.getUTCFullYear()}-${pad2(vn.getUTCMonth() + 1)}-${pad2(vn.getUTCDate())}`;
}

/** Check whether two half-open intervals [aStart, aEnd) and [bStart, bEnd) overlap. */
export function intervalsOverlap(
  aStartIso: string,
  aEndIso: string,
  bStartIso: string,
  bEndIso: string,
): boolean {
  const aStart = new Date(aStartIso).getTime();
  const aEnd = new Date(aEndIso).getTime();
  const bStart = new Date(bStartIso).getTime();
  const bEnd = new Date(bEndIso).getTime();
  return aStart < bEnd && bStart < aEnd;
}

/** Validate booking input against MVP operating hours, 30-min grid, duration, and past time rules. */
export function validateBookingInput(
  input: BookingInput,
  now: Date = new Date(),
): ValidationResult {
  const roomId = typeof input.roomId === "string" ? input.roomId.trim() : "";
  if (!roomId) {
    return { ok: false, error: "Vui lòng chọn phòng học." };
  }

  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (!title) {
    return { ok: false, error: "Vui lòng nhập mục đích đặt phòng." };
  }
  if (title.length > MAX_TITLE_LENGTH) {
    return {
      ok: false,
      error: `Mục đích đặt phòng tối đa ${MAX_TITLE_LENGTH} ký tự.`,
    };
  }

  const dateParts =
    typeof input.date === "string" ? parseDateParts(input.date) : null;
  if (!dateParts) {
    return { ok: false, error: "Ngày đặt không hợp lệ." };
  }

  const startMin =
    typeof input.startTime === "string"
      ? parseTimeMinutes(input.startTime)
      : null;
  const endMin =
    typeof input.endTime === "string" ? parseTimeMinutes(input.endTime) : null;
  if (startMin === null || endMin === null) {
    return { ok: false, error: "Khung giờ không hợp lệ." };
  }

  if (startMin % 30 !== 0 || endMin % 30 !== 0) {
    return {
      ok: false,
      error: "Giờ bắt đầu và kết thúc phải theo bước 30 phút (:00 hoặc :30).",
    };
  }

  if (startMin < OPEN_MINUTES || endMin > CLOSE_MINUTES) {
    return {
      ok: false,
      error: "Phòng học chỉ hoạt động trong khung 07:00 – 21:00.",
    };
  }

  if (startMin >= endMin) {
    return {
      ok: false,
      error: "Giờ bắt đầu phải nhỏ hơn giờ kết thúc.",
    };
  }

  const durationMinutes = endMin - startMin;
  if (
    durationMinutes < MIN_DURATION_MINUTES ||
    durationMinutes > MAX_DURATION_MINUTES
  ) {
    return {
      ok: false,
      error: "Thời lượng đặt phòng phải từ 30 phút đến 3 giờ.",
    };
  }

  const dayRange = getDayRangeUtc(input.date);
  if (!dayRange) {
    return { ok: false, error: "Ngày đặt không hợp lệ." };
  }

  const dayStartMs = new Date(dayRange.dayStartIso).getTime();
  const startMs = dayStartMs + startMin * 60 * 1000;
  const endMs = dayStartMs + endMin * 60 * 1000;

  if (startMs < now.getTime()) {
    return {
      ok: false,
      error: "Không thể đặt khung giờ đã qua trong quá khứ.",
    };
  }

  return {
    ok: true,
    value: {
      roomId,
      title,
      startAtIso: new Date(startMs).toISOString(),
      endAtIso: new Date(endMs).toISOString(),
      durationMinutes,
    },
  };
}
