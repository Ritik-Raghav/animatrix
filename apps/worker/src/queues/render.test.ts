import { expect, it } from "vitest";
import { numbersCheck } from "./render";
import { renderSpecification, studioRenderPlan } from "@animatrix/shared";

it("F19-T03: flag a wrong midpoint even if both endpoints are correct", () => {
  const labels = [
    { frame: 0, text: "0 km" },
    { frame: 60, text: "6,400 km" },
    { frame: 120, text: "0 km" },
  ];
  expect(numbersCheck(labels, ["0 km to 6371 km"])).toMatchObject({ frame: 60, status: "warn" });
  expect(numbersCheck(labels, ["0 km to 6400 km"])).toMatchObject({ frame: null, status: "pass" });
});
it("F18-T02: odd-length portrait clocks retain the last frame in 30 fps output", () => {
  const plan = studioRenderPlan(3217 / 60, true, 30);
  expect(renderSpecification("1080p30", 3217, true)).toEqual({
    width: 1080,
    height: 1920,
    frames: 1609,
    fps: 30,
  });
  expect(plan.chunks.at(-1)?.end).toBe(1608);
  expect(renderSpecification("4k60", 3217, true)).toEqual({
    width: 2160,
    height: 3840,
    frames: 3217,
    fps: 60,
  });
});
