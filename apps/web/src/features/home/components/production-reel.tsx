import { STEPS } from "@animatrix/shared";
import { Maximize2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Frame } from "@/components/frame";
import { cn } from "@/lib/cn";
import { ArtworkSvg } from "../artwork/artwork";
import type { ProjectStatus, ProjectSummary } from "../types";
import { STATUS } from "../../projects/status";
import { ReelControls } from "./reel-controls";
import { SectionHeading } from "./section-heading";

/** The same colours as the progress strip: blue is moving, amber needs you, green is done. */
const DOT: Record<ProjectStatus, string> = {
  in_progress: "bg-blue",
  waiting: "bg-amber",
  ready: "bg-green",
  published: "bg-text-2",
};

function useReel(count: number) {
  const list = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ before: false, after: false });
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const measure = () => {
      const before = el.scrollLeft > 1;
      const after = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setEdges((prev) =>
        prev.before === before && prev.after === after ? prev : { before, after },
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener("scroll", measure);
    measure();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, [count]);
  function move(direction: number) {
    const el = list.current;
    const first = el?.children[0],
      second = el?.children[1];
    if (!el || !first || !second) return;
    const distance = second.getBoundingClientRect().left - first.getBoundingClientRect().left;
    el.scrollBy({
      left: direction * distance,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  return { list, edges, move };
}

export function ProductionReel({
  projects,
  onProject,
  isSample,
}: {
  projects: ProjectSummary[];
  onProject: (id: string) => void;
  isSample: boolean;
}) {
  const { list, edges, move } = useReel(projects.length);
  return (
    <section aria-labelledby="reel-h">
      <SectionHeading
        id="reel-h"
        aside={
          <div className="flex items-center gap-2">
            {isSample && <span>Sample data</span>}
            {(edges.before || edges.after) && (
              <ReelControls
                previous={edges.before ? () => move(-1) : undefined}
                next={edges.after ? () => move(1) : undefined}
              />
            )}
          </div>
        }
      >
        In production
      </SectionHeading>
      {!projects.length && (
        <p className="border-t border-rule py-4 text-14 text-text-2">
          Start a video above to see its progress here.
        </p>
      )}
      <ul
        ref={list}
        aria-label="Projects in production"
        className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-5 overflow-x-auto px-4 pb-2 pt-1 md:-mx-8 md:scroll-px-8 md:px-8 xl:mx-0 xl:grid xl:grid-cols-4 xl:overflow-visible xl:px-0 xl:pb-0"
      >
        {projects.map((p) => {
          const index = STEPS.findIndex((step) => step.kind === p.step);
          return (
            <li key={p.id} className="w-[min(72vw,260px)] shrink-0 snap-start xl:w-auto">
              <article className="group relative grid gap-3" aria-labelledby={p.id + "-title"}>
                <Frame runtime={p.runtime}>
                  <ArtworkSvg artwork={p.artwork} />
                  <span
                    aria-hidden
                    className="absolute right-2 top-2 rounded-chip bg-frame-badge p-1 text-frame-badge-text opacity-0 transition-opacity duration-120 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100"
                  >
                    <Maximize2 size={16} />
                  </span>
                </Frame>
                <div className="grid gap-1">
                  <h3 id={p.id + "-title"} className="text-14 font-semibold leading-5 text-text">
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      aria-describedby={p.id + "-state"}
                      className="text-left after:absolute after:inset-0 hover:text-blue focus-visible:after:outline-2 focus-visible:after:outline-blue"
                      onClick={() => onProject(p.id)}
                    >
                      {p.title}
                    </button>
                  </h3>
                  <p
                    id={p.id + "-state"}
                    className="flex items-center gap-2 text-13 text-text-2"
                    title={STATUS[p.status].label}
                  >
                    <span
                      aria-hidden
                      className={cn("size-2 shrink-0 rounded-mark", DOT[p.status])}
                    />
                    <span className="sr-only">{STATUS[p.status].label}: </span>
                    <span className="min-w-0 truncate">{STEPS[index]?.label}</span>
                    <span className="ml-auto shrink-0 tabular-nums">
                      Step {index + 1} of {STEPS.length}
                    </span>
                  </p>
                </div>
              </article>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
