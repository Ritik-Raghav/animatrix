import { it, expect } from "vitest";
import { scriptSettings } from "@animatrix/shared";
import { spelling } from "./script";
it("F20-T06: title, description, caption and cover spelling follows the channel dictionary", async () => {
  const texts = ["The colour of light", "A distant star", "Meet Zorbax", "Brght sky"];
  const british = await spelling(
    texts,
    scriptSettings({ spellingVariant: "british", dictionary: ["Zorbax"] }),
  );
  expect(british).toContain("brght");
  expect(british).not.toContain("colour");
  expect(british).not.toContain("zorbax");
  expect(await spelling(texts, scriptSettings({ spellingVariant: "american" }))).toContain(
    "colour",
  );
});
