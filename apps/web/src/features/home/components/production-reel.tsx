import { Frame } from "@/components/frame";
import { ProgressStrip, type StripTone } from "@/components/progress-strip";
import { Chip } from "@/components/ui/chip";
import { ArtworkSvg } from "../artwork/artwork";
import type { ProjectStatus, ProjectSummary } from "../types";
import { SectionHeading } from "./section-heading";

const STATUS: Record<
  ProjectStatus,
  { label: string; tone: "rough" | "waiting" | "done" | "neutral"; strip: StripTone }
> = {
  in_progress: { label: "In progress", tone: "rough", strip: "progress" },
  waiting: { label: "Waiting for you", tone: "waiting", strip: "waiting" },
  ready: { label: "Ready to upload", tone: "done", strip: "done" },
  published: { label: "Published", tone: "neutral", strip: "done" },
};

/** Projects as a reel of frames, the ones waiting for you first. Scrolls sideways on narrow screens. */
export function ProductionReel({
  projects,
  isSample,
}: {
  projects: ProjectSummary[];
  isSample: boolean;
}) {
  return (
    <section aria-labelledby="reel-h">
      <SectionHeading id="reel-h" aside={isSample ? "Sample data" : undefined}>
        In production
      </SectionHeading>
      <ul
        tabIndex={0}
        aria-label="Projects in production"
        className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-2 md:-mx-8 md:scroll-px-8 md:px-8 xl:mx-0 xl:grid xl:grid-cols-4 xl:overflow-visible xl:px-0 xl:pb-0"
      >
        {projects.map((p) => {
          const s = STATUS[p.status];
          return (
            <li key={p.id} className="w-[min(78vw,280px)] shrink-0 snap-start xl:w-auto">
              <article aria-labelledby={`${p.id}-title`}>
                <Frame runtime={p.runtime}>
                  <ArtworkSvg artwork={p.artwork} />
                </Frame>
                <ProgressStrip step={p.step} tone={s.strip} className="mt-2.5" />
                <h3 id={`${p.id}-title`} className="mt-3 text-14 font-semibold leading-5 text-text">
                  {p.title}
                </h3>
                <Chip tone={s.tone} className="mt-2">
                  {s.label}
                </Chip>
                <p className="mt-1.5 text-13 text-text-2">{p.statusText}</p>
              </article>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
