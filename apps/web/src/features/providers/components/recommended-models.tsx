import type {
  CapabilityView,
  LocalJobProgress,
  LocalModelView,
  LocalSetup,
} from "@animatrix/shared";
import { useId, useState } from "react";
import { Check, ChevronRight, Download, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/cn";
import { useCancelJob, useStartDownload } from "../api";
import { fitSentence, formatGb, speedSentence } from "../format";
import { Notice } from "./notice";
import { SectionHeading } from "./section-heading";

const GROUPS = [
  { fit: "well", title: "Runs well here", note: "Fits in graphics memory." },
  {
    fit: "slow",
    title: "Runs slowly here",
    note: "Uses system RAM for part of the model.",
  },
] as const;

/** One line on how an installed model did in its check (F04-T09). */
export function CheckSummary({ capability }: { capability: CapabilityView }) {
  const speed = speedSentence(capability.tokensPerSec);
  const format = `followed the format ${capability.jsonPasses} of ${capability.jsonTries} times`;
  return (
    <p className={cn("text-13", capability.verdict === "weak" ? "text-amber" : "text-text-2")}>
      {capability.verdict === "weak"
        ? `The model ${format}${capability.contextOk ? "" : " and lost track of a long prompt"}, so it may give weaker results.`
        : `The model ${format} and kept track of a long prompt.`}
      {speed && <span className="text-text-2"> {speed}</span>}
    </p>
  );
}

/** A thin bar in the "in progress" blue, plus what's happening in words. */
export function JobProgress({
  progress,
  onCancel,
  cancelling,
}: {
  progress: LocalJobProgress;
  onCancel: () => void;
  cancelling: boolean;
}) {
  const percent =
    progress.total > 0 ? Math.min(100, Math.round((progress.completed / progress.total) * 100)) : 0;
  const words =
    progress.phase === "queued"
      ? "Waiting to start"
      : progress.phase === "checking"
        ? progress.status || "Starting the check"
        : progress.total > 0
          ? `Downloading, ${formatGb(progress.completed / 1e9)} of ${formatGb(progress.total / 1e9)}`
          : "Starting the download";
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between gap-3 text-13">
        <span className="tabular-nums text-text" aria-live="polite">
          {words}
          {progress.phase === "downloading" && progress.total > 0 && (
            <span className="text-text-2"> ({percent}%)</span>
          )}
        </span>
        <Button
          variant="ghost"
          size="sm"
          className="-mr-2 pointer-coarse:h-11"
          loading={cancelling}
          onClick={onCancel}
        >
          Cancel
        </Button>
      </div>
      {progress.phase === "downloading" && (
        <div
          role="progressbar"
          aria-label={words}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress.total ? percent : undefined}
          className="h-1 overflow-hidden rounded-mark bg-rule"
        >
          <div
            className="h-full bg-blue origin-left motion-safe:transition-transform duration-(--dur-base) ease-out"
            style={{ transform: `scaleX(${percent / 100})` }}
          />
        </div>
      )}
    </div>
  );
}

function ModelRow({
  model,
  setup,
  best,
}: {
  model: LocalModelView;
  setup: LocalSetup;
  best: boolean;
}) {
  const start = useStartDownload();

  const cancel = useCancelJob();
  const free = setup.hardware.freeDiskMb;
  const needMb = model.downloadGb * 1024 + 1024;
  const noSpace = free !== null && free < needMb;
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const job = model.job;
  const licence = (
    <a
      href={model.libraryUrl}
      target="_blank"
      rel="noreferrer noopener"
      className="inline-flex items-center gap-1 underline-offset-4 hover:text-text hover:underline"
    >
      {model.licence ?? "View licence"}
      <ExternalLink aria-hidden className="size-3.5 shrink-0" />
      <span className="sr-only"> for {model.label} (opens in a new tab)</span>
    </a>
  );
  return (
    <>
      <tr
        className={cn(
          "border-t border-rule hover:bg-panel focus-within:bg-panel",
          open && "bg-panel",
        )}
      >
        <th scope="row" className="text-left font-medium">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={detailsId}
            onClick={() => setOpen(!open)}
            className="flex min-h-14 w-full items-center gap-1.5 py-2 pr-1 text-left text-text sm:gap-2 sm:px-3 sm:text-14"
          >
            <ChevronRight
              aria-hidden
              className={cn(
                "size-4 shrink-0 text-text-2 motion-safe:transition-transform duration-(--dur-base)",
                open && "rotate-90 text-blue",
              )}
            />
            <span className="min-w-0 wrap-anywhere">{model.label}</span>
            {best && (
              <Chip tone="done" className="max-sm:hidden">
                Best fit
              </Chip>
            )}
          </button>
        </th>
        <td className="whitespace-nowrap text-right tabular-nums">{formatGb(model.downloadGb)}</td>
        <td className="whitespace-nowrap text-right tabular-nums">{formatGb(model.needGb)}</td>
        <td className="text-right tabular-nums">
          <span className="hidden sm:inline">{model.contextK}K</span>
        </td>
        <td className="lg:pl-8 text-text-2">
          <span className="hidden lg:inline">{licence}</span>
        </td>
        <td className="text-right sm:pr-3">
          {job ? (
            <span className="text-blue max-sm:sr-only">
              {job.progress.phase === "checking"
                ? "Checking"
                : job.progress.phase === "queued"
                  ? "Queued"
                  : "Downloading"}
            </span>
          ) : model.installed ? (
            <span className="inline-flex items-center gap-1.5 text-text-2">
              <Check aria-hidden className="size-4" />
              <span className="max-sm:sr-only">Downloaded</span>
            </span>
          ) : (
            <Button
              size="sm"
              icon={<Download />}
              className="max-sm:size-10 max-sm:px-0 pointer-coarse:h-11 max-sm:pointer-coarse:w-11"
              disabled={!setup.ollama.reachable || noSpace}
              loading={start.isPending}
              aria-label={`Download ${model.label}`}
              onClick={() =>
                start.mutate(model.id, {
                  onError: (err) =>
                    toast.error(`${model.label} didn't start downloading`, {
                      description: err.message,
                    }),
                })
              }
            >
              <span className="max-sm:hidden">Download</span>
            </Button>
          )}
        </td>
      </tr>
      {(job || (noSpace && !model.installed)) && (
        <tr>
          <td colSpan={6} className="px-2 pb-3 sm:px-3">
            {job ? (
              <JobProgress
                progress={job.progress}
                cancelling={cancel.isPending}
                onCancel={() =>
                  cancel.mutate(job.id, { onError: (err) => toast.error(err.message) })
                }
              />
            ) : (
              <p className="text-right text-text-2">Needs {Math.ceil(needMb / 1024)} GB free</p>
            )}
          </td>
        </tr>
      )}
      <tr id={detailsId} hidden={!open} className="bg-panel">
        <td colSpan={6} className="pb-4 pl-6 pr-3 text-text-2 sm:pl-9">
          <p className="max-w-[72ch] text-text">
            {model.notes} {fitSentence(model.tiers)}
          </p>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-5 gap-y-1">
            <span className="wrap-anywhere">{model.id}</span>
            <span>
              {model.activeB
                ? `${model.activeB}B of ${model.paramsB}B active`
                : `${model.paramsB}B parameters`}
            </span>
            <span className="sm:hidden">{model.contextK}K context</span>
            <span className="lg:hidden">{licence}</span>
          </div>
        </td>
      </tr>
    </>
  );
}

export function RecommendedModels({ setup }: { setup: LocalSetup }) {
  const hidden = setup.models.filter((m) => m.fit === "too_large").length;
  // The biggest model that still fits in graphics memory writes best at full speed.
  const best = setup.models
    .filter((m) => m.fit === "well")
    .reduce<LocalModelView | null>((a, m) => (!a || m.paramsB > a.paramsB ? m : a), null);
  return (
    <section aria-labelledby="recommended-h">
      <SectionHeading
        id="recommended-h"
        description="Sorted by how well each one runs on the hardware above. Select a model for details."
      >
        Download a model
      </SectionHeading>
      {!setup.ollama.reachable && (
        <Notice className="mb-4">
          Downloads go through Ollama, which isn't running. Start it, then select Check again.
        </Notice>
      )}
      {hidden === setup.models.length ? (
        <p className="border-y border-rule py-4 text-14">
          No recommended models fit the current memory settings.
        </p>
      ) : (
        <table
          aria-label="Recommended models"
          className="w-full table-fixed border-y border-rule text-left text-13"
        >
          <thead className="text-text-2">
            <tr className="[&>th]:py-2.5 [&>th]:font-medium">
              <th scope="col" className="pl-5 sm:pl-9">
                Model
              </th>
              <th scope="col" className="w-[4.25rem] text-right sm:w-24">
                File size
              </th>
              <th scope="col" className="w-[4.5rem] text-right sm:w-24">
                Memory
              </th>
              <th scope="col" className="w-0 text-right sm:w-20 lg:w-24">
                <span className="hidden sm:inline">Context</span>
              </th>
              <th scope="col" className="w-0 lg:w-[23%] lg:pl-8">
                <span className="hidden lg:inline">Licence</span>
              </th>
              <th scope="col" className="w-14 text-right sm:w-36 sm:pr-3">
                <span className="sr-only">Action</span>
              </th>
            </tr>
          </thead>
          {GROUPS.map((group) => {
            const models = setup.models.filter((m) => m.fit === group.fit);
            if (!models.length) return null;
            return (
              <tbody key={group.fit}>
                <tr className="border-t border-rule bg-panel">
                  <th
                    scope="rowgroup"
                    colSpan={6}
                    className="px-2 py-2 text-left font-normal sm:px-3"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-3">
                      <h4 className="font-semibold">{group.title}</h4>
                      <span className="text-text-2">{group.note}</span>
                    </div>
                  </th>
                </tr>
                {models.map((m) => (
                  <ModelRow key={m.id} model={m} setup={setup} best={m.id === best?.id} />
                ))}
              </tbody>
            );
          })}
        </table>
      )}
      <p className="mt-3 text-13 text-text-2">
        {hidden > 0 &&
          `${hidden} larger ${hidden === 1 ? "model needs" : "models need"} more memory. `}
        Sizes and licences from Ollama,{" "}
        {new Date(setup.catalogueChecked).toLocaleDateString("en-GB", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })}
        .
      </p>
    </section>
  );
}
