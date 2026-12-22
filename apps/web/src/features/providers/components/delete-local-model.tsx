import { AI_STAGES } from "@animatrix/shared";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { freedNote } from "@/lib/disk";
import { stageModelsQuery, useDeleteLocalModel } from "../api";
import { formatBytes, STAGE_LABEL } from "../format";

/**
 * Confirms deleting a model Ollama downloaded: what it frees, and what happens to each step
 * that uses it (its next fallback takes over, or the step is left without a model).
 */
export function DeleteLocalModel({
  model,
  sizeBytes,
  onClose,
}: {
  model: string;
  sizeBytes: number | undefined;
  onClose: () => void;
}) {
  const stages = useQuery(stageModelsQuery);
  const remove = useDeleteLocalModel();
  const isThis = (l: { provider: string; model: string }) =>
    l.provider === "ollama" && l.model === model;
  const using = AI_STAGES.flatMap((stage) => {
    const chain = stages.data?.stages[stage] ?? [];
    return chain.some(isThis) ? [{ stage, left: chain.filter((l) => !isThis(l)).length }] : [];
  });
  const size = formatBytes(sizeBytes);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="top-1/2 -translate-y-1/2 p-5 sm:p-6">
        <DialogTitle className="type-heading wrap-anywhere">Delete {model}?</DialogTitle>
        <DialogDescription className="mt-2 text-14 text-text-2">
          This can’t be undone. Ollama removes it from this computer
          {size ? `, freeing about ${size}` : ""}. You can download it again later.
        </DialogDescription>
        {using.length > 0 && (
          <div className="mt-4 border-y border-rule py-3 text-14">
            <p className="font-medium">Steps that use it</p>
            <ul className="mt-1.5 grid gap-1 text-text-2">
              {using.map(({ stage, left }) => (
                <li key={stage}>
                  <span className="text-text">{STAGE_LABEL[stage]}</span>
                  {left
                    ? " moves to its next fallback."
                    : " is left without a model. Choose another in Step models."}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <DialogClose asChild>
            <Button variant="ghost" className="h-11 px-3">
              Keep it
            </Button>
          </DialogClose>
          <Button
            variant="danger"
            className="h-11 px-4"
            loading={remove.isPending}
            disabled={stages.isPending}
            // mutateAsync, not mutate with callbacks: the success refresh removes this model's row,
            // which unmounts this dialog, and per-call callbacks are skipped after an unmount.
            onClick={() =>
              remove.mutateAsync({ model, release: using.length > 0 }).then(
                ({ freedBytes, released }) => {
                  toast(`${model} deleted`, {
                    description:
                      [freedNote(freedBytes), released.length ? `Removed from ${released.map((s) => STAGE_LABEL[s]).join(", ")}.` : ""] // prettier-ignore
                        .filter(Boolean)
                        .join(" ") || undefined,
                  });
                  onClose();
                },
                (err: Error) =>
                  toast.error(`${model} wasn’t deleted`, { description: err.message }),
              )
            }
          >
            Delete permanently
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
