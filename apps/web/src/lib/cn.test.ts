import { describe, expect, it } from "vitest";
import { cn } from "./cn";

describe("cn", () => {
  it("keeps a token colour and a token size together", () => {
    expect(cn("text-on-blue", "text-14")).toBe("text-on-blue text-14");
    expect(cn("text-text-2 text-13")).toBe("text-text-2 text-13");
  });

  it("resolves conflicts within the same kind of class", () => {
    expect(cn("text-13", "text-16")).toBe("text-16");
    expect(cn("bg-panel", "bg-panel-2")).toBe("bg-panel-2");
    expect(cn("rounded-chip", "rounded-float")).toBe("rounded-float");
    expect(cn("px-2", "px-4")).toBe("px-4");
  });
});
