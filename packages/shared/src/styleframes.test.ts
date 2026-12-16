import { OUTRO_SECONDS } from "./script-lint";
import { studioFrame, studioProfile, studioRenderPlan, studioCueFrame } from "./studio";
import { it, expect } from "vitest";
import {
  shotTiming,
  animaticFrames,
  stylePlan,
  projectPalette,
  modelBookSchema,
} from "./styleframes";
import { makeTimeline, timingDefaults } from "./timeline";

it("F15-T01: use line and cue boundaries, with a bounded selection of key frames", () => {
  const audio = {
    duration: 60.018,
    buildId: crypto.randomUUID(),
    lines: Array.from({ length: 15 }, (_, i) => ({
      id: crypto.randomUUID(),
      start: i * 4,
      duration: 4,
      words: [{ w: "Sun", s: 0.25, e: 0.5 }],
      warnings: [],
    })),
  };
  const t = makeTimeline(audio, null, {
    ...timingDefaults(audio),
    cues: [{ lineId: audio.lines[2]!.id, index: 0, name: "Zoom" }],
  });
  const plan = stylePlan(t);
  expect(plan.filter((b) => b.keyframe)).toHaveLength(10);
  expect(plan.find((b) => b.cue === "Zoom")?.start).toBe(8.25);
  expect(plan).toHaveLength(16);
});
it("F15-T02: apply the saved palette and reject embedded markup in model paths", () => {
  expect(projectPalette({ palette: [{ role: "accent", hex: "#FA8000" }] }).accent).toBe("#FA8000");
  const layer = { colour: "text", stroke: 0, d: "M10 10L0 0Z" };
  expect(
    modelBookSchema.safeParse({
      direction: "Line art",
      models: [{ name: "Earth", layers: [layer, layer, { ...layer, d: "<image/>" }] }],
    }).success,
  ).toBe(false);
});
it("F15-T03: quantise the whole animatic once, within a frame of the master", () => {
  for (const s of [1.22, 5.11, 60.018, 720.51])
    expect(Math.abs(animaticFrames(s) / 60 - s)).toBeLessThan(1 / 60);
});

it("F15-T03: follow the studio master and quantise each absolute boundary once", () => {
  expect(studioFrame(655.55)).toBe(39333);
  expect(shotTiming(1.008, 2.016, 1.008).duration).toBe(61);
  expect(shotTiming(1, 3, 1.35).iris).toBe(0.5);
  expect(shotTiming(1, 3, 1.7).iris).toBe(1);
});

it("F18-T02: match the Light Never Ages master with eight contiguous 4K60 chunks", () => {
  const plan = studioRenderPlan(649.7);
  expect(plan).toMatchObject({
    width: 3840,
    height: 2160,
    frames: 38982,
    fps: 60,
    gl: ["vulkan", "swangle"],
  });
  expect(plan.chunks).toHaveLength(8);
  let next = 0;
  for (const chunk of plan.chunks) {
    expect(chunk.start).toBe(next);
    expect(chunk.flags).toContain("--crf=12");
    next = chunk.end + 1;
  }
  expect(next).toBe(plan.frames);
  expect(studioRenderPlan(1 / 60, true)).toMatchObject({
    width: 2160,
    height: 3840,
    chunks: [{ start: 0, end: 0 }],
  });
  expect(() => studioRenderPlan(0)).toThrow(RangeError);
});
it("F16-T06: lead a spoken word by three frames without starting before frame zero", () => {
  expect(studioCueFrame(1)).toBe(57);
  expect(studioCueFrame(0.01)).toBe(0);
});
it("F16-T08: keep video 4's clock around the narration and the Playbook's 4K and 1080p outputs", () => {
  expect(studioProfile).toMatchObject({
    leadInSeconds: 0.8,
    titleCardSeconds: 1.2,
    endScreenSeconds: OUTRO_SECONDS,
    cueToleranceFrames: 1,
    final: [3840, 2160],
    proxy: [1920, 1080],
  });
  expect(studioFrame(studioProfile.leadInSeconds)).toBe(48);
});
