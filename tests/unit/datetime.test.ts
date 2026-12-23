import { describe, it, expect } from "vitest";
import {
  doDateRangesOverlap,
  formatThaiDate,
  formatThaiDateTime,
  formatThaiTime,
  getAttendanceWindowState,
  getBangkokDateISO,
} from "@/lib/datetime";
import { sanitizeCsvCell } from "@/lib/utils";

describe("datetime (Asia/Bangkok & Buddhist Era)", () => {
  it("formats YYYY-MM-DD in Thai Buddhist Era (+543)", () => {
    expect(formatThaiDate("2026-12-24")).toBe("24 ธ.ค. 2569");
    expect(formatThaiDate("2026-12-24", { fullMonth: true })).toBe(
      "24 ธันวาคม 2569"
    );
  });

  it("converts UTC timestamp to Asia/Bangkok date and 24-hour time", () => {
    // 2026-12-24T17:30:00Z = 2026-12-25 00:30 Asia/Bangkok
    const utc = new Date("2026-12-24T17:30:00Z");
    expect(getBangkokDateISO(utc)).toBe("2026-12-25");
    expect(formatThaiTime(utc)).toBe("00:30 น.");
    expect(formatThaiDateTime(utc)).toBe("25 ธ.ค. 2569 00:30 น.");
  });

  it("evaluates attendance window states accurately", () => {
    // 19:59 Bangkok = 12:59 UTC
    expect(getAttendanceWindowState(new Date("2026-12-24T12:59:00Z"))).toBe(
      "before_open"
    );
    // 20:00 Bangkok = 13:00 UTC
    expect(getAttendanceWindowState(new Date("2026-12-24T13:00:00Z"))).toBe(
      "open"
    );
    // 21:59 Bangkok = 14:59 UTC
    expect(getAttendanceWindowState(new Date("2026-12-24T14:59:00Z"))).toBe(
      "open"
    );
    // 22:00 Bangkok = 15:00 UTC
    expect(getAttendanceWindowState(new Date("2026-12-24T15:00:00Z"))).toBe(
      "late"
    );
    // 23:00 Bangkok = 16:00 UTC
    expect(getAttendanceWindowState(new Date("2026-12-24T16:00:00Z"))).toBe(
      "cutoff_passed"
    );
  });

  it("detects leave range overlap with exclusive end", () => {
    expect(
      doDateRangesOverlap(
        "2026-12-24T08:00:00+07:00",
        "2026-12-24T12:00:00+07:00",
        "2026-12-24T11:00:00+07:00",
        "2026-12-24T15:00:00+07:00"
      )
    ).toBe(true);

    // Touching boundary should NOT overlap
    expect(
      doDateRangesOverlap(
        "2026-12-24T08:00:00+07:00",
        "2026-12-24T12:00:00+07:00",
        "2026-12-24T12:00:00+07:00",
        "2026-12-24T16:00:00+07:00"
      )
    ).toBe(false);
  });
});

describe("security helpers", () => {
  it("neutralizes spreadsheet formula injection", () => {
    expect(sanitizeCsvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(sanitizeCsvCell("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(sanitizeCsvCell("สมชาย")).toBe("สมชาย");
  });
});
