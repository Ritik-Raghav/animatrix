import type { Database } from "@animatrix/db";

/**
 * A job's progress bar: named phases, each a share of the bar. Work that can be counted (audit
 * frames, preview frames, takes) reports exact fractions; a single long model call advances
 * along an estimate that slows as it nears the phase's end and never claims to be done.
 */
export interface Progress {
  /** Start a phase covering `from`–`to` percent. With `expectSeconds`, the bar creeps on its own. */
  phase(label: string, from: number, to: number, expectSeconds?: number): void;
  /** How far through the current phase (0–1), when it can be counted. */
  fraction(f: number): void;
  stop(): void;
}

/** A progress bar that goes nowhere, for jobs run without one (tests, rewrites). */
export const noProgress: Progress = { phase() {}, fraction() {}, stop() {} };

/** The estimate's curve: about 63 % of the way at the expected time, 90 % at 2.3 times it. */
export const eased = (elapsed: number, expected: number) =>
  0.95 * (1 - Math.exp(-elapsed / Math.max(1, expected)));

export function jobProgress(
  db: Database,
  jobId: string,
  publish: (progress: number, phase: string) => unknown,
  tickMs = 2000,
): Progress {
  let label = "",
    from = 0,
    to = 0,
    expect = 0,
    started = 0,
    sent = -1,
    sentLabel = "",
    timer: ReturnType<typeof setInterval> | undefined;
  const write = (pct: number) => {
    const n = Math.max(sent, Math.min(99, Math.round(pct)));
    if (n === sent && label === sentLabel) return;
    sent = n;
    sentLabel = label;
    void db.job
      .updateMany({ where: { id: jobId, state: "running" }, data: { progress: n, phase: label } })
      .then(() => publish(n, label))
      .catch(() => undefined);
  };
  const stopTimer = () => {
    clearInterval(timer);
    timer = undefined;
  };
  return {
    phase(next, a, b, expectSeconds) {
      stopTimer();
      label = next.slice(0, 160);
      from = a;
      to = b;
      expect = expectSeconds ?? 0;
      started = performance.now();
      write(a);
      if (expect)
        timer = setInterval(
          () => write(from + (to - from) * eased((performance.now() - started) / 1000, expect)),
          tickMs,
        );
    },
    fraction(f) {
      stopTimer();
      write(from + (to - from) * Math.max(0, Math.min(1, f)));
    },
    stop: stopTimer,
  };
}
