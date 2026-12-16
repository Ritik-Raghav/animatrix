import {
  hookSeconds,
  hooksContentSchema,
  beatsContentSchema,
  researchContentSchema,
  type StepView,
  type StepKind,
  type ProjectView,
} from "@animatrix/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Play, Square } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { field } from "../providers/components/add-key-dialog";
import { useVoicePreview } from "../providers/use-voice-preview";
import { voiceSetupQuery } from "../providers/voice-api";
import type { useStepAction } from "./project-api";
import { BeatSheet } from "./beat-sheet";

export type StoryProps = {
  step: StepView;
  project: ProjectView;
  action: ReturnType<typeof useStepAction>;
  onOpen: (kind: StepKind) => void;
};

function HookList({ step, action, onOpen }: StoryProps) {
  const voice = useQuery(voiceSetupQuery);
  const preview = useVoicePreview();
  const [selected, setSelected] = useState(step.current?.choice ?? 0);
  const parsed = hooksContentSchema.safeParse(step.current?.content);
  if (!parsed.success) return <p role="alert">This version can’t be read. Write another set.</p>;
  const { hooks, wpm } = parsed.data;
  const approved = step.state === "approved";
  const saved = voice.data?.voice;
  return (
    <div className="grid gap-4">
      <p className="text-13 text-text-2">Time to the first reveal at {wpm} words per minute.</p>
      <fieldset className="min-w-0 divide-y divide-rule border-y border-rule">
        <legend className="sr-only">Cold opens</legend>
        {hooks.map((hook, i) => (
          <label
            key={hook.style}
            className={cn(
              "grid grid-cols-[auto_1fr_auto] items-start gap-3 border-l-2 px-3 py-4",
              selected === i ? "border-blue bg-blue-wash" : "border-transparent",
              !approved && "cursor-pointer hover:bg-panel-2",
            )}
          >
            <input
              type="radio"
              className="mt-1 size-4 accent-blue"
              name="cold-open"
              checked={selected === i}
              disabled={approved}
              onChange={() => {
                preview.stop();
                setSelected(i);
              }}
            />
            <span className="grid min-w-0 gap-1 wrap-anywhere">
              <span className="type-label text-text-2">
                {hook.style === "you scenario"
                  ? "You scenario"
                  : hook.style[0]!.toUpperCase() + hook.style.slice(1)}
              </span>
              <span className="text-16 font-semibold">{hook.opening}</span>
              <span className="text-14 text-text-2">{hook.visual}</span>
            </span>
            <span className="text-13 tabular-nums">
              {hookSeconds(hook.opening, wpm).toFixed(1)} s
            </span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        {approved ? (
          <>
            <Button variant="primary" onClick={() => onOpen("beats")}>
              Go to Beat sheet
            </Button>
            <Button
              loading={action.isPending}
              onClick={() =>
                action.mutate({ kind: "hooks", action: "reopen", body: { version: step.version } })
              }
            >
              Change hook
            </Button>
          </>
        ) : (
          step.state === "awaiting_review" && (
            <Button
              variant="primary"
              loading={action.isPending}
              onClick={() => {
                preview.stop();
                action.mutate({
                  kind: "hooks",
                  action: "approve",
                  body: { version: step.version, choice: selected },
                });
              }}
            >
              Use this hook
            </Button>
          )
        )}
        {voice.isPending ? (
          <span role="status" className="text-13">
            Loading voice…
          </span>
        ) : voice.isError ? (
          <Button onClick={() => void voice.refetch()}>Retry voice setup</Button>
        ) : saved ? (
          <Button
            icon={preview.state ? <Square /> : <Play />}
            onClick={() =>
              preview.state
                ? preview.stop()
                : void preview.play({ ...saved, text: hooks[selected]!.opening })
            }
          >
            {preview.state?.phase === "loading"
              ? "Cancel preview"
              : preview.state
                ? "Stop preview"
                : "Listen with " + saved.voiceName}
          </Button>
        ) : (
          <Link
            className="text-14 text-blue hover:underline"
            to="/providers"
            search={{ tab: "voice" }}
          >
            Choose a voice to listen
          </Link>
        )}
      </div>
    </div>
  );
}

export function StoryPanel(props: StoryProps) {
  const { project, step, action } = props;
  const [note, setNote] = useState("");
  const [dirty, setDirty] = useState(false);
  const hooks = step.kind === "hooks";
  const research = researchContentSchema.safeParse(
    project.steps.find((s) => s.kind === "research")?.current?.content,
  );
  const facts = research.data?.facts ?? [];
  const usable = facts.filter((f) => !f.disputed && f.verifiedBy !== "unverified").length;
  const beats = beatsContentSchema.safeParse(step.current?.content);
  return (
    <div className="grid min-w-0 gap-4 text-14">
      {!step.current && (
        <div className="grid gap-2 border-y border-rule py-4">
          <p>
            {hooks
              ? "Compare five openings and the first image viewers will see."
              : "Start with your chosen hook and map each act to a sequence of shots."}
          </p>
          <p className="text-text-2">
            {usable} of {facts.length} facts available. Disputed and unverified facts stay out of
            the draft.
          </p>
          {!usable && (
            <button
              className="justify-self-start text-blue"
              onClick={() => props.onOpen("research")}
            >
              Review facts
            </button>
          )}
        </div>
      )}
      {step.current &&
        (hooks ? (
          <HookList {...props} />
        ) : beats.success ? (
          <BeatSheet {...props} initial={beats.data.beats} onDirty={setDirty} />
        ) : (
          <p role="alert">This beat sheet can’t be read. Write another draft.</p>
        ))}
      {step.state !== "approved" && !dirty && (
        <div className="grid gap-3">
          {step.current && (
            <label className="grid gap-1 type-label">
              Changes for the next draft
              <input
                className={field}
                value={note}
                maxLength={1000}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          )}
          <Button
            variant={step.current ? "secondary" : "primary"}
            className="justify-self-start pointer-coarse:h-11"
            disabled={!usable}
            loading={action.isPending}
            onClick={() =>
              action.mutate({
                kind: step.kind,
                action: "run",
                body: { version: step.version, note },
              })
            }
          >
            {step.current ? "Write again" : hooks ? "Write hooks" : "Write beat sheet"}
          </Button>
        </div>
      )}
    </div>
  );
}
