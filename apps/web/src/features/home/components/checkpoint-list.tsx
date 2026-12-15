import { useRef } from "react";
import { ChevronRight, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDay } from "../format";
import type { ActivityEvent, Checkpoint } from "../types";
import { useStudioChange } from "../use-studio";
import { SectionHeading } from "./section-heading";

export function CheckpointList({
  checkpoints,
  latest,
  onReview,
}: {
  checkpoints: Checkpoint[];
  latest: ActivityEvent | undefined;
  onReview: (c: Checkpoint) => void;
}) {
  const restoreId = useRef<string | null>(null);
  const undo = useStudioChange();
  const decisionId = latest?.decisionId;
  return (
    <section aria-labelledby="waiting-h">
      <SectionHeading
        id="waiting-h"
        aside={
          <span aria-live="polite" className="tabular-nums">
            {checkpoints.length ? checkpoints.length + " pending" : "All caught up"}
          </span>
        }
      >
        Waiting for you
      </SectionHeading>
      {checkpoints.length === 0 ? (
        <p className="border-t border-rule py-4 text-14 text-text-2">
          Nothing needs your approval. New checkpoints appear here as soon as a step finishes.
        </p>
      ) : (
        <ol className="divide-y divide-rule border-t border-rule">
          {checkpoints.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                aria-haspopup="dialog"
                ref={(node) => {
                  if (node && restoreId.current === c.id) {
                    restoreId.current = null;
                    node.focus();
                  }
                }}
                onClick={() => onReview(c)}
                className="group flex min-h-12 w-full items-center gap-3 py-3 text-left transition-colors duration-120 hover:bg-panel-2 sm:px-2"
              >
                <span aria-hidden className="size-2 shrink-0 rounded-mark bg-amber" />
                <span className="grid min-w-0 flex-1 gap-0.5 sm:flex sm:items-baseline sm:gap-6">
                  <span className="text-14 font-medium text-text group-hover:text-blue sm:flex-1">
                    {c.action}
                  </span>
                  <span className="flex items-baseline justify-between gap-4 text-13 text-text-2 sm:w-72">
                    <span className="min-w-0 truncate">{c.projectTitle}</span>
                    <time className="shrink-0 tabular-nums" dateTime={c.since}>
                      <span className="sr-only">Waiting since </span>
                      {formatDay(c.since)}
                    </time>
                  </span>
                </span>
                <ChevronRight
                  className="size-4 shrink-0 text-text-2 group-hover:text-blue"
                  aria-hidden
                />
              </button>
            </li>
          ))}
        </ol>
      )}
      {latest && decisionId && (
        <div className="flex items-center justify-between gap-2 border-t border-rule py-2 sm:pl-2">
          <div role="status" className="grid min-w-0 gap-1">
            <span className="type-label">{latest.text}</span>
            <span className="truncate text-13 text-text-2">{latest.projectTitle}</span>
          </div>
          <Button
            variant="ghost"
            className="pointer-coarse:h-11"
            loading={undo.isPending}
            icon={<Undo2 />}
            onClick={() => {
              restoreId.current = decisionId;
              undo.mutate(
                { type: "undo", id: decisionId },
                {
                  onError: () => {
                    restoreId.current = null;
                  },
                },
              );
            }}
          >
            Undo
          </Button>
        </div>
      )}
      {undo.isError && (
        <p role="alert" className="mt-2 text-13 text-red">
          {undo.error.message}
        </p>
      )}
    </section>
  );
}
