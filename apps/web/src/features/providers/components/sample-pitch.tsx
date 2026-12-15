import {
  samplePitchResultSchema,
  type JobView,
  type Registry,
  type SamplePitchResult,
  type StageLink,
} from "@animatrix/shared";
import { useQuery } from "@tanstack/react-query";
import { PenLine } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { jobQuery, useSamplePitch } from "../api";
import { formatCost, formatDuration, modelLabel } from "../format";
import { field } from "./add-key-dialog";
import { SectionHeading } from "./section-heading";

const FORMATS = [
  { value: "explainer", label: "Explainer" },
  { value: "short", label: "Short" },
] as const;

function Elapsed({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);
  return (
    <span className="tabular-nums">
      {Math.max(0, Math.round((now - Date.parse(since)) / 1000))} s
    </span>
  );
}

/** Runs the Pitches step once, end to end through the job queue (F04-T11, F04-T20). */
export function SamplePitch({ registry, chain }: { registry: Registry; chain: StageLink[] }) {
  const [topic, setTopic] = useState("");
  const [format, setFormat] = useState<"explainer" | "short">("explainer");
  const [jobId, setJobId] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const start = useSamplePitch();
  const job = useQuery({ ...jobQuery(jobId ?? "none"), enabled: jobId !== null });
  const ids = { topic: useId(), error: useId(), heading: useId() };
  const running = start.isPending || job.data?.state === "queued" || job.data?.state === "running";
  const primary = chain[0];

  function submit() {
    if (topic.trim().length < 3) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    start.mutate({ topic: topic.trim(), format }, { onSuccess: ({ jobId: id }) => setJobId(id) });
  }

  return (
    <section aria-labelledby={ids.heading}>
      <SectionHeading
        id={ids.heading}
        description={
          primary
            ? `Writes one pitch with ${modelLabel(registry, primary.provider, primary.model)}, the model for Pitches, through the job queue.`
            : "Choose a model for Pitches above to try it."
        }
      >
        Try a pitch
      </SectionHeading>
      <form
        className="grid gap-3 border-t border-rule pt-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-start"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="grid gap-1.5">
          <label htmlFor={ids.topic} className="sr-only">
            Topic
          </label>
          <input
            id={ids.topic}
            value={topic}
            onChange={(e) => {
              setTopic(e.target.value);
              if (e.target.value.trim().length >= 3) setInvalid(false);
            }}
            maxLength={500}
            placeholder="Why is the sky dark at night?"
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? ids.error : undefined}
            disabled={!primary}
            className={field + " h-10 text-14 disabled:opacity-45 pointer-coarse:h-11"}
          />
          {invalid && (
            <p id={ids.error} role="alert" className="text-13 text-red">
              Describe the topic first.
            </p>
          )}
        </div>
        <Segmented
          label="Format"
          value={format}
          onValueChange={setFormat}
          options={FORMATS}
          className="w-full sm:w-48"
          disabled={!primary || running}
        />
        <Button
          type="submit"
          variant="primary"
          icon={<PenLine />}
          loading={running}
          disabled={!primary}
          className="h-10 pointer-coarse:h-11"
        >
          {running ? "Drafting" : "Draft a pitch"}
        </Button>
      </form>

      <div aria-live="polite" className="mt-4">
        {start.isError && (
          <p role="alert" className="text-14 text-red">
            {start.error.message}
          </p>
        )}
        {job.data && <JobOutcome registry={registry} job={job.data} />}
      </div>
    </section>
  );
}

function JobOutcome({ registry, job }: { registry: Registry; job: JobView }) {
  if (job.state === "queued" || job.state === "running") {
    return (
      <p className="text-13 text-text-2">
        {job.state === "queued" ? "Waiting for a worker" : "Drafting"},{" "}
        <Elapsed since={job.createdAt} />
      </p>
    );
  }
  if (job.state === "failed" || job.state === "cancelled") {
    return (
      <div role="alert" className="grid gap-1 border-l-2 border-red pl-3 text-14">
        <p className="text-text">{job.error?.message ?? "The pitch didn't finish."}</p>
        {job.error?.hint && <p className="text-13 text-text-2">{job.error.hint}</p>}
        {job.error?.attempts && job.error.attempts.length > 1 && (
          <ul className="mt-1 grid gap-0.5 text-13 text-text-2">
            {job.error.attempts.map((a) => (
              <li key={a.provider + a.model}>
                {modelLabel(registry, a.provider, a.model)}: {a.error}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  const parsed = samplePitchResultSchema.safeParse(job.result);
  if (!parsed.success) return <p className="text-14 text-red">The result couldn't be read.</p>;
  return <PitchCard registry={registry} result={parsed.data} />;
}

function PitchCard({ registry, result }: { registry: Registry; result: SamplePitchResult }) {
  const pitch = result.pitches[0];
  if (!pitch) return null;
  const used = modelLabel(registry, result.provider, result.model);
  const tokens = result.usage.inputTokens + result.usage.outputTokens;
  return (
    <article className="grid gap-4 rounded-control border border-rule bg-panel p-5 sm:p-6">
      <div className="grid gap-2">
        <h3 className="type-heading text-balance">{pitch.title}</h3>
        <p className="max-w-[64ch] text-16 text-text">{pitch.hook}</p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <h4 className="type-label text-text-2">Journey</h4>
          <ol className="mt-2 grid list-decimal gap-1 pl-5 text-14 marker:text-text-2">
            {pitch.journey.map((stop) => (
              <li key={stop}>{stop}</li>
            ))}
          </ol>
        </div>
        <div>
          <h4 className="type-label text-text-2">Surprises</h4>
          <ul className="mt-2 grid list-disc gap-1 pl-5 text-14 marker:text-text-2">
            {pitch.surprises.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      </div>
      <div>
        <h4 className="type-label text-text-2">Reveal</h4>
        <p className="mt-1 max-w-[64ch] text-14">{pitch.reveal}</p>
      </div>
      {result.warnings.length > 0 && (
        <ul className="grid gap-0.5 border-l-2 border-amber pl-3 text-13 text-text-2">
          {result.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <dl className="flex flex-wrap gap-x-6 gap-y-1 border-t border-rule pt-3 text-13 text-text-2">
        <div className="flex gap-1.5">
          <dt className="sr-only">Model</dt>
          <dd className="text-text">{used}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt>Time</dt>
          <dd className="tabular-nums">{formatDuration(result.durationMs)}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt>Tokens</dt>
          <dd className="tabular-nums">{tokens.toLocaleString("en-GB")}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt>Cost</dt>
          <dd className="tabular-nums">{formatCost(result.costMicros)}</dd>
        </div>
      </dl>
      {result.attempts.length > 0 && (
        <p className="-mt-2 text-13 text-text-2">
          {result.attempts
            .map((a) => `${modelLabel(registry, a.provider, a.model)} didn't answer (${a.error})`)
            .join("; ")}
          , so {used} did.
        </p>
      )}
    </article>
  );
}
