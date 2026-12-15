import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import type { QueuedTopic } from "../types";
import { SectionHeading } from "./section-heading";

/** How many queued topics Home shows. The topic queue screen has them all. */
const SHOWN = 3;

/** The next few topics from the queue, each one click from the composer. */
export function UpNext({
  queue,
  firstVideoNumber,
  onUse,
}: {
  queue: QueuedTopic[];
  firstVideoNumber: number;
  onUse: (topic: QueuedTopic) => void;
}) {
  return (
    <section aria-labelledby="next-h">
      <SectionHeading
        id="next-h"
        aside={
          <Link
            to="/queue"
            className="rounded-control text-13 text-text-2 underline-offset-4 transition-colors duration-120 hover:text-text hover:underline"
          >
            Edit queue
          </Link>
        }
      >
        Up next
      </SectionHeading>
      {!queue.length ? (
        <p className="border-t border-rule py-4 text-14 text-text-2">
          Add a topic in the queue to plan the next video.
        </p>
      ) : (
        <ol className="divide-y divide-rule border-t border-rule">
          {queue.slice(0, SHOWN).map((t, i) => (
            <li key={t.id} className="flex min-h-12 items-center gap-4 py-3 sm:px-2">
              <span className="w-16 shrink-0 text-13 tabular-nums text-text-2 max-sm:hidden">
                Video {firstVideoNumber + i}
              </span>
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="text-12 tabular-nums text-text-2 sm:hidden">
                  Video {firstVideoNumber + i}
                </span>
                <span className="text-14 font-medium text-text">{t.title}</span>
                {t.hook && (
                  <span className="truncate text-13 text-text-2 max-sm:line-clamp-2 max-sm:whitespace-normal">
                    {t.hook}
                  </span>
                )}
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="text-text pointer-coarse:h-11"
                onClick={() => onUse(t)}
              >
                Use topic
              </Button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
