import type { ScriptLine, ResearchContent, RewriteInput } from "@animatrix/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Play, Square } from "lucide-react";
import { useState, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { field } from "../providers/components/add-key-dialog";
import { useVoicePreview } from "../providers/use-voice-preview";
import { voiceSetupQuery } from "../providers/voice-api";
import { useRewrite } from "./script-api";

type Props = {
  line: ScriptLine;
  projectId: string;
  facts: ResearchContent["facts"];
  locked: boolean;
  input: RefObject<HTMLTextAreaElement | null>;
  update: (patch: Partial<ScriptLine>) => void;
  insert: () => void;
  remove: () => void;
  only: boolean;
};
const choices = {
  tighten: "Tighten",
  visualise: "Make more visual",
  simplify: "Simplify",
} as const;
export function LineTools({
  line,
  projectId,
  facts,
  locked,
  input,
  update,
  insert,
  remove,
  only,
}: Props) {
  const voice = useQuery(voiceSetupQuery);
  const preview = useVoicePreview();
  const rewrite = useRewrite(projectId);
  const [part, setPart] = useState({ start: 0, end: 0, original: "" });
  function selection() {
    const start = input.current?.selectionStart ?? 0,
      end = input.current?.selectionEnd ?? 0;
    return {
      start: start === end ? 0 : start,
      end: start === end ? line.text.length : end,
      original: line.text,
    };
  }
  function ask(action: RewriteInput["action"]) {
    const range = selection();
    setPart(range);
    rewrite.mutate({ action, text: line.text.slice(range.start, range.end) });
  }
  const result =
    part.original.slice(0, part.start) + (rewrite.data ?? "") + part.original.slice(part.end);
  const saved = voice.data?.voice;
  return (
    <div className="grid min-w-0 gap-3 pb-2 text-13">
      <div className="flex flex-wrap items-center gap-1">
        {saved ? (
          <Button
            size="sm"
            icon={preview.state ? <Square /> : <Play />}
            disabled={!line.text.trim()}
            onClick={() => {
              if (preview.state) preview.stop();
              else {
                const { start, end } = selection();
                void preview.play({ ...saved, text: line.text.slice(start, end) });
              }
            }}
          >
            {preview.state ? "Stop" : "Listen"}
          </Button>
        ) : voice.isPending ? (
          <span role="status">Loading voice…</span>
        ) : voice.isError ? (
          <Button size="sm" onClick={() => void voice.refetch()}>
            Retry voice
          </Button>
        ) : (
          <Link
            to="/providers"
            search={{ tab: "voice" }}
            className="mr-2 text-blue hover:underline"
          >
            Choose voice
          </Link>
        )}
        {!locked &&
          (Object.keys(choices) as RewriteInput["action"][]).map((action) => (
            <Button
              key={action}
              size="sm"
              variant="ghost"
              className="text-text pointer-coarse:h-11"
              disabled={!line.text.trim() || rewrite.isPending}
              loading={rewrite.isPending && rewrite.variables?.action === action}
              onClick={() => ask(action)}
            >
              {choices[action]}
            </Button>
          ))}
      </div>
      {!locked && <p className="text-text-2">Select a passage or use the whole line.</p>}
      {rewrite.error && (
        <p role="alert" className="text-red">
          {rewrite.error.message}
        </p>
      )}
      {rewrite.data && !locked && (
        <div
          className="grid gap-2 border-l-2 border-blue bg-blue-wash p-3 text-14 wrap-anywhere"
          aria-live="polite"
        >
          <del className="text-text-2">{part.original.slice(part.start, part.end)}</del>
          <ins className="no-underline">{rewrite.data}</ins>
          {result.length > 400 && (
            <p className="text-red">The replacement exceeds 400 characters.</p>
          )}
          {line.text !== part.original && <p>The line changed. Request a new suggestion.</p>}
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="primary"
              disabled={result.length > 400 || line.text !== part.original}
              onClick={() => {
                update({ text: result });
                rewrite.reset();
              }}
            >
              Accept
            </Button>
            <Button size="sm" onClick={() => rewrite.reset()}>
              Reject
            </Button>
          </div>
        </div>
      )}
      <fieldset disabled={locked} className="grid min-w-0 gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          {(["section", "job", "visual"] as const).map((k) => (
            <label key={k} className={k === "visual" ? "grid gap-1 sm:col-span-2" : "grid gap-1"}>
              {{ section: "Section", job: "Job", visual: "Visual" }[k]}
              <input
                className={field}
                value={line[k]}
                maxLength={k === "section" ? 160 : 1500}
                onChange={(e) => update({ [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {(["surprise", "transition"] as const).map((k) => (
            <label key={k} className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-blue"
                checked={line[k]}
                onChange={(e) => update({ [k]: e.target.checked })}
              />
              {k === "surprise" ? "Surprise" : "Transition without a claim"}
            </label>
          ))}
        </div>
        <details open={(line.facts.length === 0 && !line.transition) || undefined}>
          <summary className="cursor-pointer font-medium">
            Research facts ({line.facts.length})
          </summary>
          {facts.map((fact, i) => {
            const checked = line.facts.includes(i + 1);
            const blocked = fact.disputed || fact.verifiedBy === "unverified";
            return (
              <label key={i} className="mt-2 flex items-start gap-2 wrap-anywhere">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-blue"
                  disabled={blocked && !checked}
                  checked={checked}
                  onChange={() =>
                    update({
                      facts: checked
                        ? line.facts.filter((n) => n !== i + 1)
                        : [...line.facts, i + 1],
                      transition: false,
                    })
                  }
                />
                {fact.claim}
                {blocked ? " (needs review)" : ""}
              </label>
            );
          })}
        </details>
        <details>
          <summary className="cursor-pointer font-medium">Story loops</summary>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {(["opens", "closes"] as const).map((k) => (
              <label key={k} className="grid gap-1">
                {k === "opens" ? "Opens" : "Closes"}
                <input
                  maxLength={100}
                  className={field}
                  placeholder="Loop name"
                  value={line[k]}
                  onChange={(e) => update({ [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
        </details>
      </fieldset>
      {!locked && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={insert}>
            Insert line below
          </Button>
          <Button variant="ghost" size="sm" disabled={only} onClick={remove}>
            Remove line
          </Button>
        </div>
      )}
    </div>
  );
}
