import { expect, it } from "vitest";
import { SAMPLE_OVERVIEW, sampleStudioService as studio } from "./sample-studio-service";

it("F06-T06: earlier queue order and approvals survive topic edits", async () => {
  const order = SAMPLE_OVERVIEW.queue.map((t) => t.id).reverse();
  localStorage.setItem(
    "animatrix:sample-studio:v1",
    JSON.stringify({ order, decisions: [{ id: "c2", at: "2026-12-04" }] }),
  );
  await studio.update({ type: "saveTopic", title: "A title", hook: "" });
  const { queue, checkpoints } = await studio.getOverview();
  expect(queue.slice(0, -1).map((t) => t.id)).toEqual(order);
  expect(queue.at(-1)?.title).toBe("A title");
  expect(checkpoints.map((c) => c.id)).not.toContain("c2");
  expect(queue[0]?.artwork).toBe("atoms");
});

it("F06-T06: an emptied queue stays empty and accepts a new topic", async () => {
  for (const topic of SAMPLE_OVERVIEW.queue)
    await studio.update({ type: "removeTopic", id: topic.id });
  expect((await studio.getOverview()).queue).toHaveLength(0);
  await expect(studio.update({ type: "saveTopic", title: "  ", hook: "Hello" })).rejects.toThrow(
    "Enter a topic title",
  );
  const { queue } = await studio.update({ type: "saveTopic", title: "  Ice  ", hook: " Why? " });
  expect(queue).toMatchObject([{ title: "Ice", hook: "Why?" }]);
  await expect(studio.update({ type: "order", ids: [] })).rejects.toThrow("Invalid topic order");
  expect((await studio.getOverview()).queue).toEqual(queue);
});
