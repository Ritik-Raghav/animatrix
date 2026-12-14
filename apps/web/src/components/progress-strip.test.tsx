import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProgressStrip } from "./progress-strip";

describe("ProgressStrip", () => {
  it("names the step in words, so colour is never the only signal", () => {
    render(<ProgressStrip step="sound" tone="waiting" />);
    expect(screen.getByRole("img", { name: "Step 10 of 13: Sound" })).toBeInTheDocument();
  });

  it("marks done, current and future steps", () => {
    const { container } = render(<ProgressStrip step="hooks" tone="progress" />);
    const ticks = Array.from(container.querySelectorAll("[role=img] > span"));
    expect(ticks).toHaveLength(13);
    expect(ticks.slice(0, 2).every((t) => t.className.includes("bg-text-2"))).toBe(true);
    expect(ticks[2]?.className).toContain("bg-blue");
    expect(ticks.slice(3).every((t) => t.className.includes("bg-rule-strong"))).toBe(true);
  });
});
