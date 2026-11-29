import { describe, expect, it } from "vitest";
import { dailyWindowLabel, isWithinDailyWindow } from "../src/category-hours";

const TZ = "Europe/Rome";
// 2026-11-29 is in CET (UTC+1).
const at = (hhmm: string) => new Date(`2026-11-29T${hhmm}:00+01:00`);

describe("category daily window", () => {
  it("no window means all day", () => {
    expect(isWithinDailyWindow(null, null, at("03:00"), TZ)).toBe(true);
  });
  it("dinner only: 18:30–23:00", () => {
    expect(isWithinDailyWindow("18:30", "23:00", at("12:30"), TZ)).toBe(false);
    expect(isWithinDailyWindow("18:30", "23:00", at("18:30"), TZ)).toBe(true);
    expect(isWithinDailyWindow("18:30", "23:00", at("22:59"), TZ)).toBe(true);
    expect(isWithinDailyWindow("18:30", "23:00", at("23:00"), TZ)).toBe(false);
  });
  it("window across midnight", () => {
    expect(isWithinDailyWindow("22:00", "02:00", at("23:30"), TZ)).toBe(true);
    expect(isWithinDailyWindow("22:00", "02:00", at("01:30"), TZ)).toBe(true);
    expect(isWithinDailyWindow("22:00", "02:00", at("12:00"), TZ)).toBe(false);
  });
  it("label", () => {
    expect(dailyWindowLabel("18:30", "23:00")).toBe("dalle 18:30 alle 23:00");
    expect(dailyWindowLabel(null, "23:00")).toBeNull();
  });
});
