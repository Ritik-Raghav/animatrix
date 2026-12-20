import type { LocalRuntime, LocalSetup, ProviderView, Registry } from "@animatrix/shared";
import { ExternalLink, MoreHorizontal, RotateCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useCancelJob, useStartCheck } from "../api";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { DeleteLocalModel } from "./delete-local-model";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { fitSentence, formatBytes, formatParams } from "../format";
import { useConnectLocal } from "../use-connect-local";
import { HardwareLine } from "./hardware-line";
import { Notice } from "./notice";
import { CheckSummary, JobProgress, RecommendedModels } from "./recommended-models";
import { SectionHeading } from "./section-heading";

/**
 * What Animatrix found on this computer (F04-T14, F04-T15). Probing saves nothing; Connect
 * adds the runtime as a provider.
 */
export function LocalRuntimes({
  registry,
  runtimes,
  providers,
  loading,
  error,
  onRefresh,
  refreshing,
  setup,
  setupError,
}: {
  registry: Registry;
  runtimes: LocalRuntime[] | undefined;
  providers: ProviderView[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  refreshing: boolean;
  /** Hardware and recommended downloads (M2b); absent while loading or in demo mode. */
  setupError: string | undefined;
  setup?: LocalSetup | undefined;
}) {
  const local = useConnectLocal();
  return (
    <div className="grid gap-14">
      {setupError && (
        <Notice tone="error" action={<RetryButton onRefresh={onRefresh} refreshing={refreshing} />}>
          Local model setup didn't load. {setupError}
        </Notice>
      )}
      {setup && <HardwareLine hardware={setup.hardware} />}
      <section aria-labelledby="local-h">
        <SectionHeading
          id="local-h"
          description="A check tests how well a model follows the format and how fast it writes here."
          aside={
            <Button
              variant="ghost"
              size="sm"
              className="text-text pointer-coarse:h-11"
              icon={<RotateCw className={cn(refreshing && "motion-safe:animate-spin")} />}
              disabled={refreshing}
              onClick={onRefresh}
            >
              Check again
            </Button>
          }
        >
          Installed models
        </SectionHeading>

        {loading ? (
          <div
            className="grid gap-2 border-t border-rule pt-4"
            aria-busy="true"
            aria-label="Checking this computer"
          >
            <Skeleton className="h-6 w-56" />
            <Skeleton className="h-10" />
          </div>
        ) : error ? (
          <p role="alert" className="border-t border-rule py-4 text-14 text-red">
            {error}
          </p>
        ) : (
          <div className="divide-y divide-rule border-t border-rule">
            {runtimes?.map((runtime) => {
              const entry = registry.providers.find((p) => p.id === runtime.provider)!;
              const connected = providers.some((p) => p.provider === runtime.provider);
              return (
                <div key={runtime.provider} className="py-4 sm:px-2">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <span
                      aria-hidden
                      className={cn(
                        "size-2 shrink-0 rounded-mark",
                        runtime.reachable ? "bg-green" : "border border-text-3",
                      )}
                    />
                    <h3 className="text-14 font-medium max-sm:flex-1 sm:w-48">{entry.label}</h3>
                    <p className="min-w-0 text-13 text-text-2 max-sm:order-last max-sm:w-full max-sm:pl-6 sm:flex-1">
                      {runtime.reachable
                        ? `Running${runtime.version ? `, version ${runtime.version}` : ""}, ${runtime.models.length} ${runtime.models.length === 1 ? "model" : "models"} installed`
                        : `Not running at ${runtime.baseUrl}`}
                    </p>
                    {runtime.reachable ? (
                      connected ? (
                        <span className="text-13 text-text-2">Connected</span>
                      ) : (
                        <Button
                          size="sm"
                          className="pointer-coarse:h-11"
                          disabled={local.pending}
                          onClick={() => void local.connect(runtime.provider, entry.label)}
                        >
                          Connect
                        </Button>
                      )
                    ) : (
                      <a
                        href={entry.setupUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex items-center gap-1 text-13 text-text-2 underline-offset-4 hover:text-text hover:underline"
                      >
                        Get {entry.label}
                        <ExternalLink aria-hidden className="size-3.5" />
                        <span className="sr-only">(opens in a new tab)</span>
                      </a>
                    )}
                  </div>
                  {!runtime.reachable && runtime.hint && (
                    <p className="mt-1 pl-6 text-13 text-text-2 sm:pl-[14.5rem]">{runtime.hint}</p>
                  )}
                  {runtime.reachable && runtime.models.length === 0 && (
                    <p className="mt-1 pl-6 text-13 text-text-2 sm:pl-[14.5rem]">
                      {runtime.provider === "ollama" && setup
                        ? "No language models yet. Choose a download below."
                        : `No language models yet. Download one in ${entry.label}, then check again.`}
                    </p>
                  )}
                  {runtime.models.length > 0 && (
                    <table
                      aria-label={`Installed models on ${entry.label}`}
                      className="mt-4 w-full table-fixed border-t border-rule text-left text-13"
                    >
                      <thead className="bg-panel text-text-2">
                        <tr className="[&>th]:py-2 [&>th]:font-medium">
                          <th scope="col" className="pl-2 sm:pl-3">
                            Installed model
                          </th>
                          <th scope="col" className="w-0 sm:w-[31%]">
                            <span className="hidden sm:inline">Step suitability</span>
                          </th>
                          <th scope="col" className="w-16 text-right sm:w-24">
                            Speed
                          </th>
                          <th scope="col" className="w-32 text-right sm:w-44">
                            <span className="sr-only">Action</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {runtime.models.map((model) => (
                          <InstalledModel
                            key={model.id}
                            model={model}
                            provider={runtime.provider}
                            setup={setup}
                          />
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
      {setup && <RecommendedModels setup={setup} />}
    </div>
  );
}

function RetryButton({ onRefresh, refreshing }: { onRefresh: () => void; refreshing: boolean }) {
  return (
    <Button size="sm" loading={refreshing} className="pointer-coarse:h-11" onClick={onRefresh}>
      Try again
    </Button>
  );
}

function InstalledModel({
  model,
  provider,
  setup,
}: {
  model: LocalRuntime["models"][number];
  provider: LocalRuntime["provider"];
  setup: LocalSetup | undefined;
}) {
  const check = useStartCheck();
  const cancel = useCancelJob();
  const facts = [
    formatParams(model.paramsB),
    model.quantization,
    formatBytes(model.sizeBytes),
  ].filter(Boolean);
  const capability = setup?.capabilities.find(
    (c) => c.provider === provider && c.model === model.id,
  );
  const job =
    (provider === "ollama" && setup?.models.find((m) => m.id === model.id)?.job) ||
    setup?.checks.find((j) => j.provider === provider && j.progress.model === model.id);
  const label = capability ? "Run again" : "Check";
  const [deleting, setDeleting] = useState(false);
  return (
    <>
      <tr className="border-t border-rule">
        <th scope="row" className="py-3 pl-2 pr-2 text-left font-normal wrap-anywhere sm:pl-3">
          <span className="font-medium sm:text-14">{model.id}</span>
          {facts.length > 0 && (
            <span className="mt-0.5 block text-balance tabular-nums text-text-2">
              {facts.join(", ")}
            </span>
          )}
        </th>
        <td className="py-3 text-text-2">
          <span className="hidden sm:inline">{fitSentence(model.tiers)}</span>
        </td>
        <td className="text-right tabular-nums text-text-2">
          {capability?.tokensPerSec ? (
            <>
              {capability.tokensPerSec}
              <span className="block sm:inline"> tok/s</span>
            </>
          ) : (
            "—"
          )}
        </td>
        <td className="text-right sm:pr-3">
          <div className="flex items-center justify-end gap-1">
            {setup && !job && (
              <Button
                size="sm"
                className="pointer-coarse:h-11"
                aria-label={`${label} ${model.id} on ${provider === "ollama" ? "Ollama" : "LM Studio"}`}
                loading={check.isPending}
                onClick={() =>
                  check.mutate(
                    { provider, model: model.id },
                    {
                      onError: (err) =>
                        toast.error("The check didn't start", { description: err.message }),
                    },
                  )
                }
              >
                {label}
              </Button>
            )}
            {provider === "ollama" && !job && (
              <Menu>
                <MenuTrigger asChild>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`More for ${model.id}`}
                    className="pointer-coarse:size-11"
                  >
                    <MoreHorizontal aria-hidden />
                  </Button>
                </MenuTrigger>
                <MenuContent align="end">
                  <MenuItem className="text-red" onSelect={() => setDeleting(true)}>
                    Delete from this computer
                  </MenuItem>
                </MenuContent>
              </Menu>
            )}
          </div>
        </td>
      </tr>
      <tr className="sm:hidden">
        <td colSpan={4} className="px-2 pb-3 text-text-2">
          {fitSentence(model.tiers)}
        </td>
      </tr>
      {deleting && (
        <tr hidden>
          <td>
            <DeleteLocalModel
              model={model.id}
              sizeBytes={model.sizeBytes}
              onClose={() => setDeleting(false)}
            />
          </td>
        </tr>
      )}
      {(job || capability) && (
        <tr>
          <td colSpan={4} className="px-2 pb-3 sm:px-3">
            {job ? (
              <div>
                <JobProgress
                  progress={job.progress}
                  cancelling={cancel.isPending}
                  onCancel={() =>
                    cancel.mutate(job.id, { onError: (err) => toast.error(err.message) })
                  }
                />
              </div>
            ) : (
              capability && (
                <div className="col-span-full max-w-[68ch]">
                  <CheckSummary capability={capability} />
                </div>
              )
            )}
          </td>
        </tr>
      )}
    </>
  );
}
