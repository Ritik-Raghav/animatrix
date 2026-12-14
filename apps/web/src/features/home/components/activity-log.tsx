import { Check, Clapperboard, Lock, Send } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { formatDay } from "../format";
import type { ActivityEvent } from "../types";
import { SectionHeading } from "./section-heading";

const ICON: Record<ActivityEvent["kind"], LucideIcon> = {
  approved: Check,
  locked: Lock,
  delivered: Send,
  rendered: Clapperboard,
};

/** What happened recently, newest first: the generation history across projects. */
export function ActivityLog({ events }: { events: ActivityEvent[] }) {
  return (
    <section aria-labelledby="activity-h">
      <SectionHeading id="activity-h">Recent activity</SectionHeading>
      <ol className="border-y border-rule">
        {events.map((e) => {
          const Icon = ICON[e.kind];
          return (
            <li
              key={e.id}
              className="grid grid-cols-[3.25rem_16px_minmax(0,1fr)] gap-3 border-b border-rule py-2.5 last:border-0"
            >
              <time dateTime={e.at} className="text-13 tabular-nums text-text-2">
                {formatDay(e.at)}
              </time>
              <Icon aria-hidden className="mt-0.5 size-4 text-text-2" />
              <p className="min-w-0 text-13">
                <span className="text-text">{e.text}</span>
                <span className="block truncate text-text-2">{e.projectTitle}</span>
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
