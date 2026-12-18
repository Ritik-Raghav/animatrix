import { Link } from "@tanstack/react-router";
import { useId, useRef, useState } from "react";
import { Check, ExternalLink, MessageSquarePlus, Undo2, Upload, X } from "lucide-react";
import {
  animationSchema,
  creditsText,
  mixOnTarget,
  soundSchema,
  type Sound,
  type SoundPick,
} from "@animatrix/shared";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { field } from "../providers/components/add-key-dialog";
import { Notice } from "../providers/components/notice";
import { useAddSound } from "./project-api";
import type { StoryProps } from "./story-panel";

/** Decibels with a true minus sign. */
const dB = (n: number, digits = 1) => n.toFixed(digits).replace("-", "−");
const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;
const media = (projectId: string, file: string, revision: number) =>
  `/api/v1/workspaces/current/projects/${projectId}/sound/media/${file}?r=${revision}`;

function PickRow({
  pick,
  projectId,
  busy,
  onSkip,
}: {
  pick: SoundPick;
  projectId: string;
  busy: boolean;
  onSkip: (state: SoundPick["state"]) => void;
}) {
  const add = useAddSound(projectId);
  const [checked, setChecked] = useState(false);
  const fileId = useId();
  const input = useRef<HTMLInputElement>(null);
  return (
    <li className="grid gap-2 border-b border-rule py-3 last:border-b-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 font-medium wrap-anywhere">{pick.need}</p>
        <span className="text-13 text-text-2">
          {pick.kind === "music" ? "Music" : "Effect"}
          {pick.state === "added" ? ", added" : pick.state === "skipped" ? ", skipped" : ""}
        </span>
      </div>
      <p className="text-13 text-text-2 wrap-anywhere">
        <a
          href={pick.page}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1 text-blue underline-offset-4 hover:underline"
        >
          {pick.title || "Open the page"}
          <ExternalLink className="size-3.5" aria-hidden />
        </a>
        {pick.creator && ` by ${pick.creator}`}
        {pick.why && `. ${pick.why}`}
      </p>
      {pick.state === "proposed" && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <label className="flex min-h-11 items-center gap-2 text-13">
            <input
              type="checkbox"
              className="size-4 accent-blue"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
            />
            The page isn’t Content ID registered or AI-generated
          </label>
          <input
            ref={input}
            id={fileId}
            type="file"
            accept="audio/mpeg,audio/wav,audio/flac,.mp3,.wav,.flac"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) add.mutate({ pickId: pick.id, file });
              e.target.value = "";
            }}
          />
          <Button
            size="sm"
            icon={<Upload />}
            disabled={!checked || busy}
            loading={add.isPending}
            onClick={() => input.current?.click()}
          >
            Add the downloaded file
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => onSkip("skipped")}>
            Skip
          </Button>
        </div>
      )}
      {pick.state === "skipped" && (
        <div>
          <Button
            size="sm"
            variant="ghost"
            icon={<Undo2 />}
            disabled={busy}
            onClick={() => onSkip("proposed")}
          >
            Restore
          </Button>
        </div>
      )}
      {add.error && (
        <p role="alert" className="text-13 text-red">
          {add.error.message}
        </p>
      )}
    </li>
  );
}

function MixReview({
  sound,
  project,
  step,
  action,
}: StoryProps & { sound: Sound & { mix: NonNullable<Sound["mix"]> } }) {
  const player = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const [comments, setComments] = useState(sound.comments);
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("");
  const busy = action.isPending;
  const approved = step.state === "approved";
  const dirty = JSON.stringify(comments) !== JSON.stringify(sound.comments);
  const { mix } = sound;
  const credits = creditsText(sound.used);
  const save = (then?: (version: number) => void) =>
    action.mutate(
      {
        kind: "sound",
        action: "versions",
        body: { version: step.version, content: { ...sound, comments }, note: "Sound review" },
      },
      {
        onSuccess: (updated) =>
          then?.(updated.steps.find((s) => s.kind === "sound")?.version ?? step.version),
      },
    );
  const seek = (t: number) => {
    if (!player.current) return;
    player.current.currentTime = t;
    void player.current.play().catch(() => undefined);
  };
  const median = mix.masking.musicUnder[2];
  return (
    <div className="grid min-w-0 gap-4">
      {mix.preview ? (
        <video
          ref={player}
          key={mix.preview}
          src={media(project.id, "preview.mp4", sound.revision)}
          controls
          preload="metadata"
          playsInline
          className="aspect-video w-full bg-stage"
          aria-label="The animation with this mix"
        />
      ) : (
        <audio
          ref={player}
          src={media(project.id, "mix.wav", sound.revision)}
          controls
          preload="metadata"
          className="w-full"
          aria-label="The mix"
        />
      )}
      <p className="max-w-[72ch] text-14">
        Mastered to {dB(mix.lufs)} LUFS with true peaks at {dB(mix.tp)} dBTP. Effects come within 6
        LU of the voice in {mix.masking.sfxClosePct.toFixed(2)} % of speech
        {median === undefined
          ? ", with no music."
          : `, and the music sits ${median.toFixed(0)} dB under the voice while it speaks.`}{" "}
        {mixOnTarget(mix) && mix.masking.sfxClosePct < 1
          ? "Every target is met."
          : "Not every target is met yet."}
      </p>
      {mix.warnings.length > 0 && (
        <Notice tone="error">
          {mix.warnings.map((w) => (
            <span key={w} className="block">
              {w}
            </span>
          ))}
        </Notice>
      )}
      {sound.summary && (
        <details className="text-14">
          <summary className="cursor-pointer text-text-2">What the sound designer did</summary>
          <p className="mt-2 max-w-[72ch] whitespace-pre-wrap wrap-anywhere">{sound.summary}</p>
        </details>
      )}
      {sound.plan && (
        <details className="text-14">
          <summary className="cursor-pointer text-text-2">The sound plan</summary>
          <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap font-sans text-13 wrap-anywhere">
            {sound.plan}
          </pre>
        </details>
      )}
      {credits && (
        <details className="text-14">
          <summary className="cursor-pointer text-text-2">Credits for the description</summary>
          <pre className="mt-2 whitespace-pre-wrap font-sans text-13 wrap-anywhere">{credits}</pre>
        </details>
      )}

      <div className="grid gap-2">
        <h3 className="font-medium">Comments</h3>
        {comments.length === 0 ? (
          <p className="text-13 text-text-2">
            Pause where the sound should change and add a comment at that moment.
          </p>
        ) : (
          <ul className="grid gap-1 text-14">
            {comments.map((c, i) => (
              <li key={i} className="flex items-start gap-3">
                <button
                  className="shrink-0 tabular-nums text-blue hover:underline"
                  onClick={() => seek(c.t)}
                >
                  {clock(c.t)}
                </button>
                <span className="min-w-0 flex-1 wrap-anywhere">{c.text}</span>
                {!approved && (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="-my-1"
                    aria-label={`Remove the comment at ${clock(c.t)}`}
                    onClick={() => setComments(comments.filter((_, j) => j !== i))}
                  >
                    <X />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!approved && (
          <div className="flex flex-wrap items-start gap-2">
            <textarea
              rows={2}
              maxLength={1000}
              className={cn(field, "min-w-0 flex-1 basis-64 text-14")}
              aria-label="Comment at the current moment"
              placeholder="What should change here?"
              value={draft}
              disabled={busy}
              onChange={(e) => setDraft(e.target.value)}
            />
            <Button
              icon={<MessageSquarePlus />}
              disabled={!draft.trim()}
              onClick={() => {
                const t = Math.round((player.current?.currentTime ?? 0) * 10) / 10;
                setComments([...comments, { t, text: draft.trim() }].sort((a, b) => a.t - b.t));
                setDraft("");
              }}
            >
              Add at this moment
            </Button>
          </div>
        )}
      </div>

      {!approved && (
        <div className="grid gap-3 border-t border-rule pt-4">
          <textarea
            rows={2}
            maxLength={1000}
            className={cn(field, "text-14")}
            aria-label="Note for the sound designer"
            placeholder="Anything else for the whole mix (optional)"
            value={note}
            disabled={busy}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex flex-wrap items-center gap-2">
            {sound.stage === "mix" ? (
              <Button
                variant="primary"
                icon={<Check />}
                loading={busy}
                disabled={dirty}
                onClick={() =>
                  action.mutate({
                    kind: "sound",
                    action: "approve",
                    body: { version: step.version },
                  })
                }
              >
                Approve the mix
              </Button>
            ) : (
              <span className="text-13 text-text-2">
                Add or skip the new sounds, then mix again to approve.
              </span>
            )}
            <Button
              loading={busy}
              disabled={!comments.length && !note.trim()}
              onClick={() =>
                save((version) =>
                  action.mutate({
                    kind: "sound",
                    action: "request-changes",
                    body: { version, note: note.trim() || "Revise the mix from the comments." },
                  }),
                )
              }
            >
              Request changes
            </Button>
            {dirty && (
              <Button variant="ghost" loading={busy} onClick={() => save()}>
                Save comments
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function SoundPanel(props: StoryProps) {
  const { project, step, action, onOpen } = props;
  const scenes = project.steps.find((s) => s.kind === "scenes");
  const timing = project.steps.find((s) => s.kind === "timeline");
  const animation = animationSchema.safeParse(scenes?.current?.content).data;
  const stored = soundSchema.safeParse(step.current?.content).data;
  const sound =
    stored && stored.animationId === scenes?.current?.id && stored.timingId === timing?.current?.id
      ? stored
      : null;
  const busy = action.isPending;
  if (!animation || scenes?.state !== "approved")
    return (
      <div className="grid justify-items-start gap-3 text-14">
        <p>Approve the animation first.</p>
        <Button onClick={() => onOpen("scenes")}>Open Animation</Button>
      </div>
    );
  const run = (note?: string) =>
    action.mutate({
      kind: "sound",
      action: "run",
      body: { version: step.version, ...(note ? { note } : {}) },
    });
  const setPick = (id: string, state: SoundPick["state"]) =>
    sound &&
    action.mutate({
      kind: "sound",
      action: "versions",
      body: {
        version: step.version,
        content: { ...sound, picks: sound.picks.map((p) => (p.id === id ? { ...p, state } : p)) },
        note: state === "skipped" ? "Skipped a new sound" : "Restored a new sound",
      },
    });
  const waiting = sound?.picks.filter((p) => p.state === "proposed").length ?? 0;
  const added = sound?.picks.filter((p) => p.state === "added").length ?? 0;

  if (!sound)
    return (
      <div className="grid justify-items-start gap-3 border-t border-rule pt-5 text-14">
        <strong className="text-16">
          {stored ? "The animation changed. Design the sound again." : "Design the sound"}
        </strong>
        <p className="max-w-[64ch]">
          Your Sound model plans music for every act and effects for every scene, places sounds from
          your library, synthesises its own effects and mixes everything under the narration. If it
          needs a recording the library hasn’t got, it shortlists Pixabay pages for you to check and
          add.
        </p>
        <p className="text-13 text-text-2">
          This can take half an hour or more and uses your Claude Code or Codex plan allowance.{" "}
          <Link to="/providers" search={{ tab: "steps" }} className="underline underline-offset-2">
            Check step models
          </Link>
        </p>
        <Button variant="primary" loading={busy} onClick={() => run()}>
          Design the sound
        </Button>
      </div>
    );

  return (
    <div className="grid min-w-0 gap-5 text-14">
      {sound.picks.length > 0 && (
        <section aria-labelledby="picks-h" className="grid gap-2">
          <h3 id="picks-h" className="font-medium">
            New sounds
          </h3>
          <p className="max-w-[72ch] text-13 text-text-2">
            The sound designer would like these recordings. Open each page, check it isn’t “Content
            ID registered” or AI-generated, download it and add it here, or skip it. Until then the
            mix uses the closest library sound.
          </p>
          <ul className="border-y border-rule">
            {sound.picks.map((pick) => (
              <PickRow
                key={pick.id}
                pick={pick}
                projectId={project.id}
                busy={busy || step.state === "approved"}
                onSkip={(state) => setPick(pick.id, state)}
              />
            ))}
          </ul>
          {waiting === 0 && sound.stage === "picks" && (
            <div>
              <Button
                variant="primary"
                loading={busy}
                onClick={() => run(added ? "Place the new sounds." : undefined)}
              >
                {added
                  ? `Mix with the ${added} new ${added === 1 ? "sound" : "sounds"}`
                  : "Mix again"}
              </Button>
            </div>
          )}
        </section>
      )}
      {sound.mix && (
        <MixReview key={step.version} {...props} sound={{ ...sound, mix: sound.mix }} />
      )}
      {step.state === "approved" && (
        <div className="flex flex-wrap items-center gap-3 border-t border-rule pt-4">
          <Button variant="primary" onClick={() => onOpen("render")}>
            Go to Render and QC
          </Button>
          <Button
            loading={busy}
            onClick={() =>
              action.mutate({ kind: "sound", action: "reopen", body: { version: step.version } })
            }
          >
            Return to review
          </Button>
        </div>
      )}
    </div>
  );
}
