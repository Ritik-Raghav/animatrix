import {
  AI_STAGES,
  type LocalRuntime,
  type LocalSetup,
  type ProviderView,
  type StageModels,
} from "@animatrix/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/cn";
import { usePageTitle } from "@/lib/use-page-title";
import { localQuery, providersQuery, registryQuery, stageModelsQuery } from "./api";
import type { ProviderTab } from "./tabs";
import { useLocalSetup } from "./use-local-setup";
import { Connections } from "./components/connections";
import { LocalRuntimes } from "./components/local-runtimes";
import { SamplePitch } from "./components/sample-pitch";
import { StageModels as StageModelsTable } from "./components/stage-models";
import { VoiceTab } from "./components/voice-tab";
import { ttsProvidersQuery, voiceSetupQuery } from "./voice-api";

/** A status dot: filled in a state colour, or a hollow ring when there's nothing yet. */
function Dot({ tone }: { tone: "done" | "waiting" | "active" | "off" | "error" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-1.5 shrink-0 rounded-mark",
        tone === "done" && "bg-green",
        tone === "waiting" && "bg-amber",
        tone === "active" && "bg-blue",
        tone === "error" && "bg-red",
        tone === "off" && "border border-text-3",
      )}
    />
  );
}

function stepsMeta(stages: StageModels["stages"]) {
  const set = AI_STAGES.filter(
    (s) => stages[s].length > 0 || (s === "styleframes" && stages.script.length > 0),
  ).length;
  const all = set === AI_STAGES.length;
  return (
    <>
      <Dot tone={all ? "done" : "waiting"} />
      {all ? `All ${set} set` : `${set} of ${AI_STAGES.length} set`}
    </>
  );
}

function connectionsMeta(providers: ProviderView[]) {
  const failing = providers.filter((p) => p.status !== "connected" && p.status !== "untested");
  const working = providers.filter((p) => p.status === "connected").length;
  if (failing.length)
    return (
      <>
        <Dot tone="error" />
        {failing.length} {failing.length === 1 ? "needs" : "need"} attention
      </>
    );
  if (!providers.length)
    return (
      <>
        <Dot tone="off" />
        None yet
      </>
    );
  return (
    <>
      <Dot tone={working ? "done" : "off"} />
      {working} connected
    </>
  );
}

function computerMeta(runtimes: LocalRuntime[] | undefined, setup: LocalSetup | undefined) {
  const job = setup?.models.find((m) => m.job)?.job ?? setup?.checks[0];
  if (job) {
    const { completed, total, phase } = job.progress;
    return (
      <>
        <Dot tone="active" />
        {phase === "downloading" && total > 0
          ? `Downloading ${Math.round((completed / total) * 100)}%`
          : phase === "queued"
            ? "Queued"
            : "Checking a model"}
      </>
    );
  }
  const running = runtimes?.filter((r) => r.reachable) ?? [];
  if (!runtimes) return <>Looking</>;
  if (!running.length)
    return (
      <>
        <Dot tone="off" />
        Not running
      </>
    );
  const n = running.reduce((sum, r) => sum + r.models.length, 0);
  return (
    <>
      <Dot tone="done" />
      {n} {n === 1 ? "model" : "models"} installed
    </>
  );
}

function voiceMeta(connected: number | undefined, voiceName: string | undefined) {
  if (voiceName)
    return (
      <>
        <Dot tone="done" />
        {voiceName}
      </>
    );
  if (connected === undefined) return <>Loading</>;
  return connected ? (
    <>
      <Dot tone="waiting" />
      No voice chosen
    </>
  ) : (
    <>
      <Dot tone="off" />
      Not connected
    </>
  );
}

/**
 * AI providers (F04) in three tabs: which model writes each step, the connections those models
 * come from, and the models that run on this computer. Each tab's label carries its live state.
 */
export function ProvidersPage() {
  usePageTitle("AI providers");
  const registry = useQuery(registryQuery);
  const providers = useQuery(providersQuery);
  const stages = useQuery(stageModelsQuery);
  const local = useQuery(localQuery);
  const setup = useLocalSetup();
  const voiceProviders = useQuery(ttsProvidersQuery);
  const voice = useQuery(voiceSetupQuery);
  const search = useSearch({ from: "/providers" });
  const navigate = useNavigate({ from: "/providers" });
  const failed = registry.error ?? providers.error ?? stages.error;
  const ready = registry.data && providers.data && stages.data;
  const loaded = Boolean(ready);
  const firstVisit = providers.data && !search.tab;
  const tab: ProviderTab =
    search.tab ?? (providers.data?.providers.length === 0 ? "connections" : "steps");
  const select = (next: string) =>
    void navigate({ search: { tab: next as ProviderTab }, replace: true });
  // On a phone the tab strip scrolls; keep the open tab in view.
  useEffect(() => {
    document
      .querySelector('[role="tab"][data-state="active"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tab, loaded]);
  // Pin the opening tab, so adding the first connection doesn't move the creator away from it.
  useEffect(() => {
    if (firstVisit) void navigate({ search: { tab }, replace: true });
  }, [firstVisit, navigate, tab]);
  const refreshLocal = () => {
    void local.refetch();
    void setup.refetch();
  };

  return (
    <Page className="max-w-[1024px]">
      <header className="mb-8">
        <h1 className="type-title">AI providers</h1>
        <p className="mt-2 max-w-[62ch] text-14 text-text-2">
          Connect your accounts, choose a model for each step and set up narration.
        </p>
      </header>
      {failed ? (
        <div role="alert" className="grid justify-items-start gap-3 border-t border-rule py-6">
          <p className="text-16 font-semibold">Providers didn't load</p>
          <p className="text-14 text-text-2">{failed.message}</p>
          <Button
            onClick={() => {
              void registry.refetch();
              void providers.refetch();
              void stages.refetch();
            }}
          >
            Try again
          </Button>
        </div>
      ) : ready ? (
        <Tabs value={tab} onValueChange={select}>
          <TabsList aria-label="AI provider settings">
            <TabsTrigger value="steps" meta={stepsMeta(stages.data.stages)}>
              Step models
            </TabsTrigger>
            <TabsTrigger value="connections" meta={connectionsMeta(providers.data.providers)}>
              Connections
            </TabsTrigger>
            <TabsTrigger value="computer" meta={computerMeta(local.data?.runtimes, setup.data)}>
              This computer
            </TabsTrigger>
            <TabsTrigger
              value="voice"
              meta={voiceMeta(voiceProviders.data?.providers.length, voice.data?.voice?.voiceName)}
            >
              Voice
            </TabsTrigger>
          </TabsList>

          <TabsContent value="steps" className="grid gap-14">
            <StageModelsTable
              registry={registry.data}
              providers={providers.data.providers}
              runtimes={local.data?.runtimes}
              stages={stages.data.stages}
              onConnect={() => select("connections")}
            />
            {providers.data.providers.length > 0 && (
              <SamplePitch registry={registry.data} chain={stages.data.stages.pitches} />
            )}
          </TabsContent>

          <TabsContent value="connections">
            <Connections
              registry={registry.data}
              providers={providers.data.providers}
              runtimes={local.data?.runtimes}
              localPending={local.isPending}
              refreshing={local.isFetching || providers.isFetching}
              onRefresh={() => {
                void providers.refetch();
                refreshLocal();
              }}
            />
          </TabsContent>

          <TabsContent value="voice">
            <VoiceTab />
          </TabsContent>

          <TabsContent value="computer">
            <LocalRuntimes
              registry={registry.data}
              runtimes={local.data?.runtimes}
              providers={providers.data.providers}
              loading={local.isPending}
              error={local.error?.message ?? null}
              refreshing={local.isFetching || (setup.isFetching && !setup.data)}
              setupError={setup.error?.message}
              onRefresh={refreshLocal}
              setup={setup.data}
            />
          </TabsContent>
        </Tabs>
      ) : (
        <div role="status" className="grid gap-4" aria-busy="true" aria-label="Loading providers">
          <div className="flex gap-6 border-b border-rule pb-3">
            <Skeleton className="h-10 w-28" />
            <Skeleton className="h-10 w-28" />
            <Skeleton className="h-10 w-28" />
          </div>
          <Skeleton className="mt-4 h-6 w-48" />
          <Skeleton className="h-64" />
        </div>
      )}
    </Page>
  );
}
