import { ArrowDown, ArrowUp, GripVertical, Pencil, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { RoughFrame } from "@/components/brand/rough-frame";
import { cn } from "@/lib/cn";
import { useQueueDrag } from "../use-queue-drag";
import { TopicEditor } from "./topic-editor";
import { Frame } from "@/components/frame";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { ArtworkSvg } from "../artwork/artwork";
import type { QueuedTopic } from "../types";
import { useStudioChange } from "../use-studio";

export function TopicQueue({
  queue,
  firstVideoNumber,
  onUse,
  isSample,
}: {
  queue: QueuedTopic[];
  firstVideoNumber: number;
  onUse: (topic: QueuedTopic) => void;
  isSample: boolean;
}) {
  const change = useStudioChange();
  const [editor, edit] = useState<QueuedTopic | null | undefined>(undefined);
  const addButton = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const { list, drag, start, track, finish, cancel } = useQueueDrag(move);
  function remove(topic: QueuedTopic) {
    const position = queue.findIndex((item) => item.id === topic.id);
    toast("Topic removed", {
      description: topic.title,
      action: {
        label: "Undo",
        onClick: () =>
          change.mutate(
            { type: "restoreTopic", topic, position },
            { onError: (err) => toast.error(err.message) },
          ),
      },
    });
  }
  const [message, announce] = useState("");
  function move(from: number, to: number) {
    const topic = queue[from];
    if (!topic || !queue[to] || from === to || change.isPending) return;
    const ids = queue.map((t) => t.id);
    ids.splice(from, 1);
    ids.splice(to, 0, topic.id);
    change.mutate(
      { type: "order", ids },
      { onSuccess: () => announce(topic.title + " moved to position " + (to + 1)) },
    );
  }
  return (
    <section aria-label="Queue">
      <div className="mb-3 flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-13 text-text-2">
          <span className="tabular-nums">
            {queue.length} {queue.length === 1 ? "topic" : "topics"}
          </span>
          {isSample && ". Sample data: changes are saved in this browser."}
        </p>
        <Button
          ref={addButton}
          size="sm"
          icon={<Plus />}
          className="pointer-coarse:h-11"
          onClick={(e) => {
            trigger.current = e.currentTarget;
            edit(null);
          }}
        >
          Add topic
        </Button>
      </div>
      <span role="status" className="sr-only">
        {message}
      </span>
      {change.isError && (
        <p role="alert" className="text-red">
          {change.error.message}
        </p>
      )}
      {!queue.length && (
        <p className="border-t border-rule py-4 text-14 text-text-2">
          Add your first topic to plan the next video.
        </p>
      )}
      <ol ref={list} className="divide-y divide-rule border-y border-rule">
        {queue.map((t, i) => (
          <li
            key={t.id}
            className={cn(
              "relative grid grid-cols-[88px_minmax(0,1fr)] items-start gap-x-4 gap-y-2 py-3 sm:grid-cols-[112px_minmax(0,1fr)_auto]",
              drag?.from === i && "bg-blue-wash",
              drag?.to === i &&
                drag.from !== i &&
                "after:absolute after:inset-x-0 after:h-0.5 after:bg-blue",
              drag?.to === i && (drag.from < i ? "after:bottom-0" : "after:top-0"),
            )}
          >
            <div
              data-drag-handle
              title="Drag to reorder"
              className="relative touch-none select-none cursor-grab active:cursor-grabbing [&>*]:pointer-events-none"
              onPointerDown={(event) => start(event, i)}
              onPointerMove={track}
              onPointerUp={finish}
              onPointerCancel={cancel}
              onLostPointerCapture={cancel}
            >
              <Frame>
                {t.artwork ? (
                  <ArtworkSvg artwork={t.artwork} />
                ) : (
                  <RoughFrame className="mx-auto h-full w-3/4" />
                )}
              </Frame>
              <GripVertical
                aria-hidden
                className="absolute left-1 top-1/2 size-4 -translate-y-1/2 text-frame-badge-text"
              />
            </div>
            <div className="min-w-0 wrap-anywhere">
              <p className="text-12 tabular-nums text-text-2">
                Video {firstVideoNumber + i}
                {!t.hook && ", no hook yet"}
              </p>
              <h3 className="text-14 font-semibold leading-5">{t.title}</h3>
              {t.hook && (
                <p className="mt-0.5 line-clamp-3 whitespace-pre-line text-13 text-text-2">
                  {t.hook}
                </p>
              )}
            </div>
            <div className="col-span-2 flex items-center justify-end gap-1 sm:col-span-1 sm:self-center">
              {([-1, 1] as const).map((delta) => {
                const label = "Move " + t.title + (delta === -1 ? " up" : " down");
                return (
                  <Tooltip key={delta} content={label}>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-11 sm:size-8 pointer-coarse:size-11"
                      aria-label={label}
                      aria-disabled={!queue[i + delta] || change.isPending}
                      onClick={() => move(i, i + delta)}
                    >
                      {delta === -1 ? <ArrowUp /> : <ArrowDown />}
                    </Button>
                  </Tooltip>
                );
              })}
              <Tooltip content="Edit topic">
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 sm:size-8 pointer-coarse:size-11"
                  aria-label={"Edit " + t.title}
                  onClick={(e) => {
                    trigger.current = e.currentTarget;
                    edit(t);
                  }}
                >
                  <Pencil aria-hidden />
                </Button>
              </Tooltip>
              <Button
                size="sm"
                className="h-11 sm:h-8 pointer-coarse:h-11"
                onClick={() => onUse(t)}
              >
                Use topic
              </Button>
            </div>
          </li>
        ))}
      </ol>
      {editor !== undefined && (
        <TopicEditor
          topic={editor}
          onRemoved={remove}
          restore={() => {
            edit(undefined);
            if (trigger.current?.isConnected) trigger.current.focus();
            else addButton.current?.focus();
          }}
        />
      )}
    </section>
  );
}
