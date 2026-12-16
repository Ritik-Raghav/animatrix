import { afterEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@animatrix/db";
import { eased, jobProgress } from "./progress";

const flush = () => new Promise((r) => setImmediate(r));

function fakeDb() {
  const writes: { progress: number; phase: string }[] = [];
  const db = {
    job: {
      updateMany: (args: { data: { progress: number; phase: string } }) => {
        writes.push(args.data);
        return Promise.resolve({ count: 1 });
      },
    },
  } as unknown as Database;
  return { db, writes };
}

describe("job progress (F23)", () => {
  afterEach(() => vi.useRealTimers());

  it("F23-T08: phases move the bar forward only, with counted fractions inside a phase", async () => {
    const { db, writes } = fakeDb();
    const published: [number, string][] = [];
    const bar = jobProgress(db, "job", (n, phase) => published.push([n, phase]));
    bar.phase("Checking the layout every sixth frame", 55, 62);
    bar.fraction(0.5);
    bar.fraction(0.5);
    bar.phase("An earlier share", 10, 20);
    bar.fraction(2);
    await flush();
    expect(writes.map((w) => w.progress)).toEqual([55, 59, 59]);
    expect(writes[2]!.phase).toBe("An earlier share");
    expect(published.at(-1)).toEqual([59, "An earlier share"]);
  });

  it("F23-T09: a long call creeps towards its phase's end without reaching it", async () => {
    vi.useFakeTimers();
    const { db, writes } = fakeDb();
    const bar = jobProgress(db, "job", () => undefined, 1000);
    bar.phase("The animator is writing batch 1", 3, 55, 40 * 60);
    vi.advanceTimersByTime(40 * 60 * 1000);
    bar.stop();
    vi.useRealTimers();
    await flush();
    const last = writes.at(-1)!.progress;
    expect(last).toBeGreaterThan(30);
    expect(last).toBeLessThan(55);
    expect(eased(0, 60)).toBe(0);
    expect(eased(1e9, 60)).toBeLessThan(1);
  });
});
