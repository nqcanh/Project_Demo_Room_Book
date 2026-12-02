import { describe, expect, it } from "vitest";
import {
  formatDateHoChiMinh,
  formatTimeHoChiMinh,
  getDayRangeUtc,
  getTodayHoChiMinh,
  intervalsOverlap,
  validateBookingInput,
} from "../lib/booking-rules";

describe("booking-rules (+07:00)", () => {
  // 2026-12-02 08:00 +07:00
  const fixedNow = new Date("2026-12-02T01:00:00.000Z");

  it("anchors day range to Asia/Ho_Chi_Minh regardless of host timezone", () => {
    // 2026-12-01T17:30:00Z is 2026-12-02 00:30 +07:00
    expect(getTodayHoChiMinh(new Date("2026-12-01T17:30:00.000Z"))).toBe("2026-12-02");
    expect(getDayRangeUtc("2026-12-02")).toEqual({
      dayStartIso: "2026-12-01T17:00:00.000Z",
      dayEndIso: "2026-12-02T17:00:00.000Z",
    });
    expect(getDayRangeUtc("invalid-date")).toBeNull();
    expect(getDayRangeUtc("2026-02-30")).toBeNull();
  });

  it("accepts valid 30-min aligned future slot within 07:00-21:00 and 30-180m", () => {
    const res = validateBookingInput(
      {
        roomId: "a",
        date: "2026-12-02",
        startTime: "09:30",
        endTime: "10:30",
        title: "  Học nhóm React  ",
      },
      fixedNow,
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.title).toBe("Học nhóm React");
      expect(res.value.startAtIso).toBe("2026-12-02T02:30:00.000Z");
      expect(res.value.endAtIso).toBe("2026-12-02T03:30:00.000Z");
      expect(formatTimeHoChiMinh(res.value.startAtIso)).toBe("09:30");
      expect(formatTimeHoChiMinh(res.value.endAtIso)).toBe("10:30");
      expect(formatDateHoChiMinh(res.value.startAtIso)).toBe("2026-12-02");
      expect(res.value.durationMinutes).toBe(60);
    }
  });

  it("accepts boundary slot 20:30-21:00 and max 180m 18:00-21:00", () => {
    expect(
      validateBookingInput(
        { roomId: "b", date: "2026-12-02", startTime: "20:30", endTime: "21:00", title: "Cuối ngày" },
        fixedNow,
      ).ok,
    ).toBe(true);
    expect(
      validateBookingInput(
        { roomId: "b", date: "2026-12-02", startTime: "18:00", endTime: "21:00", title: "3 giờ" },
        fixedNow,
      ).ok,
    ).toBe(true);
  });

  it("rejects same-day past time, odd minutes, outside 07:00-21:00, >180m, start>=end, empty or >120 title", () => {
    const badCases = [
      { roomId: "a", date: "2026-12-02", startTime: "07:30", endTime: "08:30", title: "Quá khứ trong ngày" },
      { roomId: "a", date: "2026-12-01", startTime: "10:00", endTime: "11:00", title: "Ngày hôm qua" },
      { roomId: "a", date: "2026-12-02", startTime: "09:15", endTime: "10:15", title: "Không bội 30p" },
      { roomId: "a", date: "2026-12-02", startTime: "06:30", endTime: "07:30", title: "Trước 07:00" },
      { roomId: "a", date: "2026-12-02", startTime: "20:00", endTime: "21:30", title: "Sau 21:00" },
      { roomId: "a", date: "2026-12-02", startTime: "09:00", endTime: "12:30", title: "Quá 180p" },
      { roomId: "a", date: "2026-12-02", startTime: "10:00", endTime: "10:00", title: "Bằng nhau" },
      { roomId: "a", date: "2026-12-02", startTime: "11:00", endTime: "10:00", title: "Ngược giờ" },
      { roomId: "a", date: "2026-12-02", startTime: "09:00", endTime: "10:00", title: "   " },
      { roomId: "a", date: "2026-12-02", startTime: "09:00", endTime: "10:00", title: "x".repeat(121) },
      { roomId: "", date: "2026-12-02", startTime: "09:00", endTime: "10:00", title: "Thiếu phòng" },
    ];
    for (const input of badCases) {
      expect(validateBookingInput(input, fixedNow).ok).toBe(false);
    }
  });

  it("treats [start, end) as half-open: adjacent allowed, partial/containment rejected", () => {
    expect(
      intervalsOverlap(
        "2026-12-02T02:00:00Z", "2026-12-02T03:00:00Z",
        "2026-12-02T03:00:00Z", "2026-12-02T04:00:00Z",
      ),
    ).toBe(false);
    expect(
      intervalsOverlap(
        "2026-12-02T02:00:00Z", "2026-12-02T03:00:00Z",
        "2026-12-02T02:30:00Z", "2026-12-02T03:30:00Z",
      ),
    ).toBe(true);
    expect(
      intervalsOverlap(
        "2026-12-02T02:00:00Z", "2026-12-02T04:00:00Z",
        "2026-12-02T02:30:00Z", "2026-12-02T03:30:00Z",
      ),
    ).toBe(true);
  });
});
