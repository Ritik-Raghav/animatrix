import {
  AI_STAGES,
  type AiStage,
  type ConnectionResult,
  type LocalRuntime,
  type ModelTier,
  type ProviderView,
  type Registry,
  type StageLink,
  type StageModels as StageModelsData,
} from "@animatrix/shared";
import { useQueries } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useId } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/cn";
import { keys, useSaveStages } from "../api";
import { connectionName, modelLabel, STAGE_LABEL, TIER } from "../format";
import { Notice } from "./notice";
import { SectionHeading } from "./section-heading";

interface Option {
  value: string;
  providerId: string;
  model: string;
  label: string;
  tiers: Record<AiStage, ModelTier> | undefined;
}

interface Group {
  label: string;
  options: Option[];
}

const encode = (providerId: string, model: string) => `${providerId}::${model}`;

/** Every model the creator can pick, grouped by connection. */
function choices(
  registry: Registry,
  providers: ProviderView[],
  runtimes: LocalRuntime[] | undefined,
  tested: Map<string, ConnectionResult>,
): Group[] {
  return providers.map((row) => {
    const entry = registry.providers.find((p) => p.id === row.provider)!;
    const models =
      entry.kind !== "local"
        ? entry.models.map((m) => ({ id: m.id, label: m.label, tiers: m.tiers }))
        : // A custom address only knows what its last test found; the default one is probed.
          (
            (row.baseUrl
              ? undefined
              : runtimes?.find((r) => r.provider === row.provider)?.models) ??
            tested.get(row.id)?.models ??
            []
          ).map((m) => ({ id: m.id, label: m.id, tiers: m.tiers }));
    return {
      label: connectionName(registry, row),
      options: models.map((m) => ({
        value: encode(row.id, m.id),
        providerId: row.id,
        model: m.id,
        label: m.label,
        tiers: m.tiers,
      })),
    };
  });
}

function ModelSelect({
  label,
  value,
  groups,
  emptyLabel,
  current,
  onChange,
  disabled,
  preceding = [],
}: {
  label: string;
  value: string;
  groups: Group[];
  emptyLabel: string;
  current: StageLink | undefined;
  onChange: (value: string) => void;
  disabled: boolean;
  preceding?: string[];
}) {
  const known = groups.some((g) => g.options.some((o) => o.value === value));
  return (
    <span className="relative block min-w-0">
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "h-9 w-full min-w-0 appearance-none truncate rounded-control border border-rule-strong bg-panel pl-3 pr-8 text-14 text-text transition-colors duration-120 hover:border-text-3 disabled:opacity-45 pointer-coarse:h-11",
          !value && "text-text-2",
        )}
      >
        <option value="">{emptyLabel}</option>
        {value && !known && current && (
          // A local model that isn't installed any more stays visible until changed.
          <option value={value}>{current.model} (not found)</option>
        )}
        {groups.map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.options.map((o) => (
              <option key={o.value} value={o.value} disabled={preceding.includes(o.value)}>
                {o.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-text-2"
      />
    </span>
  );
}

/** Model per pipeline stage: a primary and up to two fallbacks, saved as soon as they change (F04). */
export function StageModels({
  registry,
  providers,
  runtimes,
  stages,
  onConnect,
}: {
  registry: Registry;
  providers: ProviderView[];
  runtimes: LocalRuntime[] | undefined;
  stages: StageModelsData["stages"];
  /** Switches to the Connections tab. */
  onConnect: () => void;
}) {
  const save = useSaveStages();
  // Connection tests land in the query cache; subscribe so new models appear at once.
  const tests = useQueries({
    queries: providers.map((p) => ({
      queryKey: keys.test(p.id),
      queryFn: () => Promise.resolve<ConnectionResult | null>(null),
      enabled: false,
      staleTime: Infinity,
    })),
  });
  const tested = new Map(
    providers.flatMap((p, i) => {
      const data = tests[i]?.data;
      return data ? [[p.id, data] as const] : [];
    }),
  );
  const groups = choices(registry, providers, runtimes, tested);
  const options = groups.flatMap((g) => g.options);
  const headId = useId();

  function update(stage: AiStage, links: { providerId: string; model: string }[]) {
    save.mutate(
      { stages: { [stage]: links } },
      {
        onError: (err) =>
          toast.error(`${STAGE_LABEL[stage]} wasn't saved`, { description: err.message }),
      },
    );
  }

  // Offer to fill empty steps with the strongest model the creator has connected.
  const empty = AI_STAGES.filter(
    (s) => !stages[s].length && !(s === "styleframes" && stages.script.length),
  );
  const suggestion = (() => {
    // A cloud provider's default model first (a rejected key doesn't count), then a local model.
    for (const row of providers) {
      const entry = registry.providers.find((p) => p.id === row.provider);
      if (!entry || entry.kind === "local" || !entry.defaultModel || row.status === "invalid")
        continue;
      return {
        providerId: row.id,
        model: entry.defaultModel,
        label: modelLabel(registry, row.provider, entry.defaultModel),
      };
    }
    const local = groups.flatMap((g) => g.options)[0];
    return local ? { providerId: local.providerId, model: local.model, label: local.label } : null;
  })();

  return (
    <section aria-labelledby={headId}>
      <SectionHeading
        id={headId}
        description="Choose a model and up to two fallbacks per step. If a model is unavailable, the next one takes over."
      >
        Model for each step
      </SectionHeading>

      {providers.length === 0 ? (
        <Notice
          action={
            <Button size="sm" className="pointer-coarse:h-11" onClick={onConnect}>
              Go to Connections
            </Button>
          }
        >
          Connect an account, an API key or a local model first. Then choose which model runs each
          step.
        </Notice>
      ) : (
        empty.length > 0 && (
          <Notice
            className="mb-4"
            action={
              suggestion && (
                <Button
                  size="sm"
                  className="pointer-coarse:h-11"
                  disabled={save.isPending}
                  onClick={() =>
                    save.mutate(
                      {
                        stages: Object.fromEntries(
                          empty.map((s) => [
                            s,
                            [{ providerId: suggestion.providerId, model: suggestion.model }],
                          ]),
                        ),
                      },
                      {
                        onSuccess: () =>
                          toast.success(
                            `${suggestion.label} set for ${empty.length} ${empty.length === 1 ? "step" : "steps"}`,
                          ),
                        onError: (err) =>
                          toast.error("Steps weren't saved", { description: err.message }),
                      },
                    )
                  }
                >
                  Use {suggestion.label} for empty steps
                </Button>
              )
            }
          >
            {empty.length === AI_STAGES.length
              ? "No step has a model yet."
              : `${empty.length} of ${AI_STAGES.length} steps have no model yet: ${empty.map((s) => STAGE_LABEL[s]).join(", ")}.`}
          </Notice>
        )
      )}

      {providers.length > 0 && (
        <div role="table" aria-label="Model for each step" className="border-t border-rule">
          <div
            role="row"
            className="hidden grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)_8rem] lg:grid-cols-[8rem_minmax(0,1fr)_minmax(0,2fr)_9rem] gap-4 border-b border-rule py-2 text-12 text-text-2 md:grid md:px-2"
          >
            <span role="columnheader">Step</span>
            <span role="columnheader">Model</span>
            <span role="columnheader">Fallbacks in order</span>
            <span role="columnheader">Quality</span>
          </div>
          {AI_STAGES.map((stage) => {
            const [primary, fallback, second] = stages[stage];
            const inherited = stage === "styleframes" && !primary && stages.script[0];
            function change(index: number, value: string) {
              const next = options.find((o) => o.value === value);
              const chain = stages[stage].map(({ providerId, model }) => ({ providerId, model }));
              if (!next && !index) return update(stage, []);
              chain.splice(
                index,
                1,
                ...(next ? [{ providerId: next.providerId, model: next.model }] : []),
              );
              update(
                stage,
                chain.filter(
                  (link, i) => i === index || encode(link.providerId, link.model) !== value,
                ),
              );
            }
            const primaryValue = primary ? encode(primary.providerId, primary.model) : "";
            const fallbackValue = fallback ? encode(fallback.providerId, fallback.model) : "";
            const effective = inherited
              ? encode(inherited.providerId, inherited.model)
              : primaryValue;
            const tier = options.find((o) => o.value === effective)?.tiers?.[stage];
            return (
              <div
                role="row"
                key={stage}
                className="grid grid-cols-2 items-center gap-x-3 gap-y-2 border-b border-rule py-3 last:border-0 md:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)_8rem] lg:grid-cols-[8rem_minmax(0,1fr)_minmax(0,2fr)_9rem] md:gap-x-4 md:px-2"
              >
                <span role="rowheader" className="col-span-2 text-14 font-medium md:col-span-1">
                  {STAGE_LABEL[stage]}
                </span>
                <span role="cell" className="min-w-0">
                  <ModelSelect
                    label={`${STAGE_LABEL[stage]} model`}
                    value={primaryValue}
                    current={primary}
                    groups={groups}
                    emptyLabel={
                      stage === "styleframes" && stages.script.length
                        ? "Use Script settings"
                        : "Choose a model"
                    }
                    disabled={save.isPending}
                    onChange={(value) => change(0, value)}
                  />
                </span>
                <span role="cell" className="grid min-w-0 gap-2 lg:grid-cols-2">
                  <ModelSelect
                    label={`${STAGE_LABEL[stage]} fallback`}
                    value={fallbackValue}
                    current={fallback}
                    preceding={[primaryValue]}
                    groups={groups}
                    emptyLabel={inherited ? "From Script" : "No fallback"}
                    disabled={save.isPending || !primary}
                    onChange={(value) => change(1, value)}
                  />
                  {fallback && (
                    <ModelSelect
                      label={`Second fallback for ${STAGE_LABEL[stage]}`}
                      value={second ? encode(second.providerId, second.model) : ""}
                      current={second}
                      preceding={[primaryValue, fallbackValue]}
                      groups={groups}
                      emptyLabel="Add fallback"
                      disabled={save.isPending}
                      onChange={(value) => change(2, value)}
                    />
                  )}
                </span>
                <span role="cell" className="col-span-2 md:col-span-1">
                  {tier ? (
                    <Chip tone={TIER[tier].tone}>{TIER[tier].label}</Chip>
                  ) : (
                    <span className={cn("text-13 text-text-2", !primary && "max-md:hidden")}>
                      {effective ? "Unknown" : "Not set"}
                    </span>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      )}
      {providers.length > 0 && (
        <p className="mt-4 text-13 text-text-2">
          Animation and Sound use Claude Code or Codex. Rendering and automated quality checks run
          locally without a model.
        </p>
      )}
    </section>
  );
}
