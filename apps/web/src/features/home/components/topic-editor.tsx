import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from "@/components/ui/dialog";
import type { QueuedTopic } from "../types";
import { useStudioChange } from "../use-studio";

const field =
  "w-full rounded-control border border-rule-strong bg-panel-2 px-3 py-2 text-16 text-text aria-invalid:border-red";

export function TopicEditor({
  topic,
  onRemoved,
  restore,
}: {
  topic: QueuedTopic | null;
  onRemoved: (topic: QueuedTopic) => void;
  restore: () => void;
}) {
  const [visible, setVisible] = useState(true);
  const [title, setTitle] = useState(topic?.title ?? "");
  const [hook, setHook] = useState(topic?.hook ?? "");
  const [invalid, setInvalid] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const error = useId();
  const change = useStudioChange();
  return (
    <Dialog open={visible} onOpenChange={setVisible}>
      <DialogContent
        className="top-1/2 max-h-[calc(100dvh-2rem)] -translate-y-1/2 overflow-y-auto overscroll-contain p-5 sm:p-6"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          restore();
        }}
      >
        <DialogTitle className="type-heading">{topic ? "Edit topic" : "Add topic"}</DialogTitle>
        <DialogDescription className="mt-1 text-14 text-text-2">
          This queue is saved in this browser.
        </DialogDescription>
        <form
          className="mt-5 grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (change.isPending) return;
            if (!title.trim()) {
              setInvalid(true);
              input.current?.focus();
              return;
            }
            change.mutate(
              { type: "saveTopic", title, hook, ...(topic ? { id: topic.id } : {}) },
              { onSuccess: () => setVisible(false) },
            );
          }}
        >
          <div className="grid gap-1.5">
            <label className="grid gap-2 type-label">
              Topic title
              <input
                className={field + " h-11"}
                ref={input}
                aria-required="true"
                aria-invalid={invalid || undefined}
                aria-describedby={invalid ? error : undefined}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (e.target.value.trim()) setInvalid(false);
                }}
                placeholder="Why do we shake hands?"
              />
            </label>
            {invalid && (
              <p role="alert" id={error} className="text-13 text-red">
                Enter a topic title.
              </p>
            )}
          </div>
          <label className="grid gap-2 type-label">
            Opening hook (optional)
            <textarea
              className={field + " min-h-24 max-h-48 resize-y"}
              rows={3}
              value={hook}
              onChange={(e) => setHook(e.target.value)}
              placeholder="What should viewers wonder about in the first few seconds?"
            />
          </label>
          {change.isError && (
            <p role="alert" className="text-13 text-red">
              {change.error.message}
            </p>
          )}
          <div className="mt-1 flex flex-wrap items-center justify-end gap-2">
            {topic && (
              <Button
                variant="danger"
                className="mr-auto h-11 px-3"
                disabled={change.isPending}
                onClick={() =>
                  change.mutate(
                    { type: "removeTopic", id: topic.id },
                    {
                      onSuccess: () => {
                        onRemoved(topic);
                        setVisible(false);
                      },
                    },
                  )
                }
              >
                Remove
              </Button>
            )}
            <DialogClose asChild>
              <Button variant="ghost" className="h-11 px-3">
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="submit"
              variant="primary"
              className="h-11 px-3"
              loading={change.isPending && change.variables?.type === "saveTopic"}
              disabled={change.isPending}
            >
              {topic ? "Save changes" : "Add to queue"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
