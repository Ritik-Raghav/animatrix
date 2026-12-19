import { useIsFetching } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type CSSProperties } from "react";

/** Loads quicker than this show nothing at all. */
const DELAY_MS = 120;

type Phase = "idle" | "start" | "run" | "done";

/**
 * Something the creator is waiting for: a page change, or a list or page loading for the first
 * time. Background refreshes of what's already on screen don't count, so live updates never
 * flicker the line.
 */
function useWaiting() {
  const navigating = useRouterState({ select: (s) => s.status === "pending" });
  const firstLoads = useIsFetching({ predicate: (q) => q.state.data === undefined });
  return navigating || firstLoads > 0;
}

const STYLE: Record<Phase, CSSProperties> = {
  idle: { opacity: 0, transform: "scaleX(0)", transition: "none" },
  start: { opacity: 1, transform: "scaleX(0.08)", transition: "none" },
  // Quick at first, then slower and slower: it never claims to be done before it is.
  run: { opacity: 1, transform: "scaleX(0.86)", transition: "transform 8s cubic-bezier(0.08, 0.7, 0.2, 1)" }, // prettier-ignore
  done: { opacity: 0, transform: "scaleX(1)", transition: "transform var(--dur-base) var(--ease-out), opacity var(--dur-slow) var(--ease-out) var(--dur-fast)" }, // prettier-ignore
};

/** A thin line across the top of the window while a page or its data is on its way. */
export function NavigationProgress() {
  const waiting = useWaiting();
  const [phase, setPhase] = useState<Phase>("idle");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let frame = 0;
    if (waiting && (phase === "idle" || phase === "done"))
      timer = setTimeout(() => setPhase("start"), phase === "idle" ? DELAY_MS : 0);
    else if (waiting && phase === "start")
      // Paint the start position first, so the run animates from it.
      frame = requestAnimationFrame(() => (frame = requestAnimationFrame(() => setPhase("run"))));
    else if (!waiting && (phase === "start" || phase === "run"))
      timer = setTimeout(() => setPhase("done"), 0);
    else if (!waiting && phase === "done") timer = setTimeout(() => setPhase("idle"), 420);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [waiting, phase]);

  return (
    <div
      role="progressbar"
      aria-label="Loading"
      aria-hidden={phase === "idle" || phase === "done"}
      data-phase={phase}
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5 origin-left bg-blue"
      style={STYLE[phase]}
    />
  );
}
