import { describe, expect, it } from "vitest";
import { formatWhen } from "./notifications-api";
import { DEFAULT_PREFS, inQuietHours, readPrefs, writePrefs } from "./notification-prefs";

const at = (hh: number, mm = 0) => new Date(2026, 11, 20, hh, mm);

describe("quiet hours (F25-T02)", () => {
  const quiet = { on: true, from: "22:00", to: "08:00" };

  it("runs past midnight", () => {
    expect(inQuietHours(quiet, at(23))).toBe(true);
    expect(inQuietHours(quiet, at(3))).toBe(true);
    expect(inQuietHours(quiet, at(8))).toBe(false);
    expect(inQuietHours(quiet, at(21, 59))).toBe(false);
  });

  it("works within a day, and is off when switched off or empty", () => {
    expect(inQuietHours({ on: true, from: "13:00", to: "14:30" }, at(14, 15))).toBe(true);
    expect(inQuietHours({ on: true, from: "13:00", to: "14:30" }, at(14, 30))).toBe(false);
    expect(inQuietHours({ ...quiet, on: false }, at(23))).toBe(false);
    expect(inQuietHours({ on: true, from: "09:00", to: "09:00" }, at(9))).toBe(false);
  });
});

describe("notification preferences", () => {
  it("start with every alert on, and keep what's changed", () => {
    window.localStorage.clear();
    expect(readPrefs()).toEqual(DEFAULT_PREFS);
    writePrefs((p) => ({ ...p, alerts: { ...p.alerts, finished: false } }));
    expect(readPrefs().alerts).toEqual({ checkpoint: true, render: true, finished: false, failed: true }); // prettier-ignore
  });

  it("fall back to the defaults field by field when storage holds something odd", () => {
    window.localStorage.setItem("animatrix:notifications", JSON.stringify({ alerts: { failed: false, render: "yes" }, desktop: 1, quiet: { on: true, from: "25:00" } })); // prettier-ignore
    expect(readPrefs()).toEqual({
      alerts: { checkpoint: true, render: true, finished: true, failed: false },
      desktop: false,
      quiet: { on: true, from: "22:00", to: "08:00" },
    });
    window.localStorage.setItem("animatrix:notifications", "{not json");
    expect(readPrefs()).toEqual(DEFAULT_PREFS);
  });
});

describe("formatWhen", () => {
  const now = at(15);
  it("is short enough for one line", () => {
    expect(formatWhen(at(14, 59).toISOString(), now)).toBe("1 min");
    expect(formatWhen(new Date(now.getTime() - 20_000).toISOString(), now)).toBe("Just now");
    expect(formatWhen(at(12).toISOString(), now)).toBe("3 h");
    expect(formatWhen(new Date(2026, 11, 19, 14, 5).toISOString(), now)).toBe("Yesterday 14:05");
    expect(formatWhen(new Date(2026, 11, 4, 9).toISOString(), now)).toBe("4 Dec");
  });
});
