import { describe, expect, it } from "vitest";
import { describeNotification, notificationPayloadSchema } from "./notifications";

describe("describeNotification (F25)", () => {
  it("names the step, the render and standalone work in plain words", () => {
    expect(describeNotification({ kind: "checkpoint", step: "styleframes" })).toBe("Style frames ready for review"); // prettier-ignore
    expect(describeNotification({ kind: "render", step: "render" })).toBe("Render finished");
    expect(describeNotification({ kind: "failed", step: "voice" })).toBe("Voice failed");
    expect(describeNotification({ kind: "finished", item: "clip" })).toBe("Animation ready");
    expect(describeNotification({ kind: "failed", item: "speech" })).toBe("Speech failed");
  });

  it("fills the payload's optional links with null", () => {
    expect(notificationPayloadSchema.parse({ title: "Speech ready", subject: "Sky" })).toEqual({
      title: "Speech ready",
      subject: "Sky",
      detail: null,
      projectId: null,
      step: null,
      clipId: null,
      speechId: null,
    });
  });
});
