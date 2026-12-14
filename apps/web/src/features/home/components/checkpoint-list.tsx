import { STEPS } from "@animatrix/shared";
import { formatDay } from "../format";
import type { Checkpoint } from "../types";
import { SectionHeading } from "./section-heading";

const stepLabel = (kind: Checkpoint["step"]) => STEPS.find((s) => s.kind === kind)?.label ?? kind;

/** Approvals and picks that are blocking a project: the most important thing on Home. */
export function CheckpointList({ checkpoints }: { checkpoints: Checkpoint[] }) {
  return (
    <section aria-labelledby="waiting-h">
      <SectionHeading
        id="waiting-h"
        aside={
          <span className="tabular-nums">
            {checkpoints.length === 0 ? "Nothing" : checkpoints.length}
          </span>
        }
      >
        Waiting for you
      </SectionHeading>
      {checkpoints.length === 0 ? (
        <p className="border-y border-rule py-4 text-14 text-text-2">
          Nothing needs your approval. New checkpoints appear here as soon as a step finishes.
        </p>
      ) : (
        <ol className="border-y border-rule">
          {checkpoints.map((c) => (
            <li key={c.id} className="relative border-b border-rule py-3 pl-4 last:border-0">
              <span
                aria-hidden
                className="absolute bottom-3 left-0 top-3 w-0.5 rounded-mark bg-amber"
              />
              <p className="text-14 font-medium text-text">{c.action}</p>
              <p className="mt-0.5 text-13 text-text-2">
                {c.projectTitle}, {stepLabel(c.step).toLowerCase()}, since {formatDay(c.since)}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
