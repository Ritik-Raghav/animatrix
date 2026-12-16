import { describe, expect, it } from "vitest";
import { auditReport, auditSpans } from "./render";
import { timingModule } from "./workspace";

describe("renderer (F16)", () => {
  it("F16-T02: group audit hits into spans 12 frames apart at most, as tools/audit.py", () => {
    const spans = auditSpans([
      { f: 480, issues: ['TEXT×TEXT "AGAIN" ↔ "OVERLAP"'] },
      { f: 486, issues: ['TEXT×TEXT "AGAIN" ↔ "OVERLAP"', 'OFFSCREEN "LATE"'] },
      { f: 492, issues: ['TEXT×TEXT "AGAIN" ↔ "OVERLAP"'] },
      { f: 600, issues: ['TEXT×TEXT "AGAIN" ↔ "OVERLAP"'] },
    ]);
    expect(spans).toEqual([
      { from: 480, to: 492, issue: 'TEXT×TEXT "AGAIN" ↔ "OVERLAP"' },
      { from: 486, to: 486, issue: 'OFFSCREEN "LATE"' },
      { from: 600, to: 600, issue: 'TEXT×TEXT "AGAIN" ↔ "OVERLAP"' },
    ]);
    expect(auditReport(spans)).toContain("0:08.00–0:08.20  f480-492");
    expect(auditReport([])).toBe("✓ no overlaps, no off-screen text");
  });

  it("F16-T08: the workspace clock renders 4K60, or 2160 × 3840 for a Short, with the 3-frame lead", () => {
    const wide = timingModule("explainer");
    expect(wide).toContain("export const FPS = 60;");
    expect(wide).toContain("export const WIDTH = 3840;");
    expect(wide).toContain("export const STAGE = {w: 1920, h: 1080};");
    expect(wide).toContain("nth = 1, lead = 0.05)");
    expect(timingModule("short")).toContain("export const WIDTH = 2160;");
  });
});
