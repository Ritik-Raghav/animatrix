import type { LocalRuntime, ProviderView, Registry } from "@animatrix/shared";
import { ExternalLink, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { fitSentence, formatBytes, formatParams } from "../format";
import { useConnectLocal } from "../use-connect-local";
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
}: {
  registry: Registry;
  runtimes: LocalRuntime[] | undefined;
  providers: ProviderView[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const local = useConnectLocal();
  return (
    <section aria-labelledby="local-h">
      <SectionHeading
        id="local-h"
        description="Ollama and LM Studio are checked at their usual addresses. Checking saves nothing."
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
        On this computer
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
                      runtime.reachable ? "bg-green" : "bg-text-3",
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
                    No language models yet. Download one in {entry.label}, then check again.
                  </p>
                )}
                {runtime.models.length > 0 && (
                  <ul className="mt-3 grid gap-2 pl-6 sm:pl-[14.5rem]">
                    {runtime.models.map((m) => {
                      const facts = [
                        formatParams(m.paramsB),
                        m.quantization,
                        formatBytes(m.sizeBytes),
                      ].filter(Boolean);
                      return (
                        <li key={m.id} className="grid gap-0.5 text-13">
                          <span className="flex flex-wrap items-baseline gap-x-3">
                            <span className="font-medium text-text">{m.id}</span>
                            {facts.length > 0 && (
                              <span className="tabular-nums text-text-2">{facts.join(", ")}</span>
                            )}
                          </span>
                          <span className="text-text-2">{fitSentence(m.tiers)}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
      <p className="mt-3 text-13 text-text-2">
        Coming next: recommendations sized to this computer's graphics card, with downloads in the
        app.
      </p>
    </section>
  );
}
