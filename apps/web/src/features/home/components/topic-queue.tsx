import { CornerDownLeft } from "lucide-react";
import { Frame } from "@/components/frame";
import { Button } from "@/components/ui/button";
import { ArtworkSvg } from "../artwork/artwork";
import type { QueuedTopic } from "../types";
import { SectionHeading } from "./section-heading";

/** The approved topics in production order. Video numbers are the real production order. */
export function TopicQueue({
  queue,
  firstVideoNumber,
  onUse,
}: {
  queue: QueuedTopic[];
  firstVideoNumber: number;
  onUse: (topic: QueuedTopic) => void;
}) {
  return (
    <section aria-labelledby="queue-h">
      <SectionHeading id="queue-h" aside="Rough until research starts">
        Up next
      </SectionHeading>
      <ol className="border-y border-rule">
        {queue.map((t, i) => (
          <li
            key={t.id}
            className="grid grid-cols-[88px_minmax(0,1fr)] items-start gap-4 border-b border-rule py-3 last:border-0 sm:grid-cols-[112px_minmax(0,1fr)_auto]"
          >
            <Frame>
              <ArtworkSvg artwork={t.artwork} />
            </Frame>
            <div className="min-w-0">
              <p className="text-12 tabular-nums text-text-2">Video {firstVideoNumber + i}</p>
              <h3 className="text-14 font-semibold leading-5 text-text">{t.title}</h3>
              <p className="mt-0.5 line-clamp-2 text-13 text-text-2">{t.hook}</p>
            </div>
            {i === 0 && (
              <Button
                size="sm"
                className="col-start-2 justify-self-start sm:col-start-3 sm:self-center"
                icon={<CornerDownLeft />}
                onClick={() => onUse(t)}
              >
                Use as next topic
              </Button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
