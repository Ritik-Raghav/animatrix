import { updateChannelBodySchema, videoSpec, type ChannelProfile } from "@animatrix/shared";
import { useQuery } from "@tanstack/react-query";
import { useId, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { RowsSkeleton } from "@/components/rows-skeleton";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { cn } from "@/lib/cn";
import { field } from "../providers/components/add-key-dialog";
import { channelQuery, useSaveChannel } from "./channel-api";

const SPELLINGS = [
  { value: "british", label: "British" },
  { value: "american", label: "American" },
] as const;
const FULL = videoSpec("explainer").range.map((s) => s / 60) as [number, number];

function Row({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  hint: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-2 border-b border-rule py-4 last:border-0 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-6">
      <div>
        <label htmlFor={htmlFor} className="type-label text-text">
          {label}
        </label>
        <p id={htmlFor && `${htmlFor}-hint`} className="mt-0.5 text-13 text-text-2">
          {hint}
        </p>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

const rulesText = (p: ChannelProfile) => p.houseRules.join("\n");
const draftOf = (p: ChannelProfile) => ({
  audience: p.audience,
  rules: rulesText(p),
  subscribeLine: p.subscribeLine,
  spelling: p.spellingVariant,
  pace: String(p.wordsPerMinute),
  min: String(p.minMinutes ?? FULL[0]),
  max: String(p.maxMinutes ?? FULL[1]),
});

function ChannelForm({ profile }: { profile: ChannelProfile }) {
  const [draft, setDraft] = useState(() => draftOf(profile));
  const [error, setError] = useState("");
  const save = useSaveChannel();
  const id = useId();
  const set = (patch: Partial<typeof draft>) => setDraft({ ...draft, ...patch });
  const dirty = JSON.stringify(draft) !== JSON.stringify(draftOf(profile));
  const number = cn(field, "w-20 text-14 tabular-nums");

  function submit() {
    const min = Number(draft.min);
    const max = Number(draft.max);
    const usual = min === FULL[0] && max === FULL[1];
    const parsed = updateChannelBodySchema.safeParse({
      audience: draft.audience,
      houseRules: draft.rules.split("\n").map((r) => r.trim()).filter(Boolean), // prettier-ignore
      subscribeLine: draft.subscribeLine,
      spellingVariant: draft.spelling,
      wordsPerMinute: Number(draft.pace),
      minMinutes: usual ? null : min,
      maxMinutes: usual ? null : max,
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      setError(
        issue.path[0] === "houseRules"
          ? "Keep to 20 house rules, each under 300 characters."
          : issue.path[0] === "minMinutes" || issue.code === "too_big"
            ? "Use 1 to 60 minutes for the length."
            : issue.message,
      );
      return;
    }
    setError("");
    save.mutate(parsed.data, {
      onSuccess: (next) => {
        setDraft(draftOf(next));
        toast("Channel saved", { description: "The next step you run follows it." });
      },
    });
  }

  return (
    <form
      className="mt-3 border-y border-rule"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Row label="Audience" hint="Who you're talking to" htmlFor={`${id}-audience`}>
        <input
          id={`${id}-audience`}
          aria-describedby={`${id}-audience-hint`}
          className={cn(field, "text-14")}
          value={draft.audience}
          maxLength={300}
          placeholder="Developers in their first job"
          onChange={(e) => set({ audience: e.target.value })}
        />
      </Row>
      <Row
        label="House rules"
        hint="One on each line, followed by every step"
        htmlFor={`${id}-rules`}
      >
        <textarea
          id={`${id}-rules`}
          aria-describedby={`${id}-rules-hint`}
          rows={4}
          className={cn(field, "text-14")}
          value={draft.rules}
          placeholder={"Explain every acronym the first time\nNever name a competitor"}
          onChange={(e) => set({ rules: e.target.value })}
        />
      </Row>
      <Row label="Subscribe line" hint="Ends every description" htmlFor={`${id}-subscribe`}>
        <input
          id={`${id}-subscribe`}
          aria-describedby={`${id}-subscribe-hint`}
          className={cn(field, "text-14")}
          value={draft.subscribeLine}
          maxLength={100}
          onChange={(e) => set({ subscribeLine: e.target.value })}
        />
      </Row>
      <Row label="Spelling" hint="Scripts, titles and text on screen">
        <Segmented
          label="Spelling"
          value={draft.spelling}
          onValueChange={(spelling) => set({ spelling })}
          options={SPELLINGS}
          className="w-full sm:w-56"
        />
      </Row>
      <Row label="Narration pace" hint="Used to estimate lengths" htmlFor={`${id}-pace`}>
        <span className="flex items-center gap-2 text-14 text-text-2">
          <input
            id={`${id}-pace`}
            aria-describedby={`${id}-pace-hint`}
            type="number"
            min={60}
            max={300}
            className={number}
            value={draft.pace}
            onChange={(e) => set({ pace: e.target.value })}
          />
          words a minute
        </span>
      </Row>
      <Row label="Explainer length" hint="The full-length format">
        <span className="flex flex-wrap items-center gap-2 text-14 text-text-2">
          <input
            aria-label="Shortest, in minutes"
            type="number"
            min={1}
            max={60}
            className={number}
            value={draft.min}
            onChange={(e) => set({ min: e.target.value })}
          />
          to
          <input
            aria-label="Longest, in minutes"
            type="number"
            min={1}
            max={60}
            className={number}
            value={draft.max}
            onChange={(e) => set({ max: e.target.value })}
          />
          minutes
        </span>
      </Row>
      {(dirty || save.isPending || error || save.error) && (
        <div className="flex flex-wrap items-center gap-3 py-4">
          <Button type="submit" variant="primary" loading={save.isPending}>
            Save channel
          </Button>
          <Button
            variant="ghost"
            disabled={save.isPending}
            onClick={() => {
              setDraft(draftOf(profile));
              setError("");
              save.reset();
            }}
          >
            Discard changes
          </Button>
          {(error || save.error) && (
            <p role="alert" className="text-13 text-red">
              {error || save.error?.message}
            </p>
          )}
        </div>
      )}
    </form>
  );
}

/** Settings › Channel (F02): what's true of every video, whatever its genre. */
export function ChannelSettings() {
  const channel = useQuery(channelQuery);
  return (
    <section aria-labelledby="channel-h">
      <h2 id="channel-h" className="type-heading">
        Channel
      </h2>
      <p className="mt-1 text-14 text-text-2">
        What stays the same in every video. Genre and tone are chosen for each one.
      </p>
      {channel.isError ? (
        <div role="alert" className="mt-3 grid justify-items-start gap-3">
          <p className="text-14 text-text-2">{channel.error.message}</p>
          <Button onClick={() => void channel.refetch()}>Try again</Button>
        </div>
      ) : channel.data ? (
        <ChannelForm profile={channel.data} />
      ) : (
        <RowsSkeleton rows={5} label="Loading the channel" detail={false} />
      )}
    </section>
  );
}
