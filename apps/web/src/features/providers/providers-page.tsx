import { useQuery } from "@tanstack/react-query";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { localQuery, providersQuery, registryQuery, stageModelsQuery } from "./api";
import { Connections } from "./components/connections";
import { LocalRuntimes } from "./components/local-runtimes";
import { SamplePitch } from "./components/sample-pitch";
import { StageModels } from "./components/stage-models";

/**
 * AI providers (F04): connect with an API key or a local runtime, choose a model per step,
 * and try a pitch end to end. One column, like Home.
 */
export function ProvidersPage() {
  const registry = useQuery(registryQuery);
  const providers = useQuery(providersQuery);
  const stages = useQuery(stageModelsQuery);
  const local = useQuery(localQuery);
  const failed = registry.error ?? providers.error ?? stages.error;

  return (
    <Page className="max-w-[1024px]">
      <PageHeader
        title="AI providers"
        description="The models that write your videos. Use an API key, run models on this computer, or both: each step can use a different model."
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-14">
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
        ) : registry.data && providers.data && stages.data ? (
          <>
            <Connections registry={registry.data} providers={providers.data.providers} />
            <LocalRuntimes
              registry={registry.data}
              runtimes={local.data?.runtimes}
              providers={providers.data.providers}
              loading={local.isPending}
              error={local.error?.message ?? null}
              refreshing={local.isFetching}
              onRefresh={() => void local.refetch()}
            />
            <StageModels
              registry={registry.data}
              providers={providers.data.providers}
              runtimes={local.data?.runtimes}
              stages={stages.data.stages}
            />
            <SamplePitch registry={registry.data} chain={stages.data.stages.pitches} />
          </>
        ) : (
          <div className="grid gap-4" aria-busy="true" aria-label="Loading providers">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-28" />
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-20" />
          </div>
        )}
      </div>
    </Page>
  );
}
