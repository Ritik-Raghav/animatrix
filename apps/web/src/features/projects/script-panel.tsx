import {
  insertScriptLine,
  lintScript,
  researchContentSchema,
  scriptContentSchema,
  scriptRange,
  spokenSeconds,
  wordCount,
  type ScriptLine,
  type ScriptContent,
  type ScriptSettings,
  type ResearchContent,
} from "@animatrix/shared";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { field } from "../providers/components/add-key-dialog";
import type { StoryProps } from "./story-panel";
import { useScriptSettings, useSpelling } from "./script-api";
import { LineTools } from "./script-line";

function Editor({
  initial,
  settings,
  project,
  step,
  action,
  facts,
  versionId,
  language,
}: StoryProps & {
  initial: ScriptContent;
  settings: ScriptSettings;
  facts: ResearchContent["facts"];
  versionId: string;
  language: ReturnType<typeof useScriptSettings>["save"];
}) {
  const [draft, setDraft] = useState(initial);
  const [original] = useState(initial);
  const [active, setActive] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [show, setShow] = useState(false);
  const [word, setWord] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const locked = step.state === "locked";
  const dirty = original !== draft;
  const { lines } = draft;
  const { query, waiting } = useSpelling(
    lines.map((l) => l.text),
    settings,
  );
  const issues = lintScript(draft, {
    settings,
    format: project.brief.format,
    facts,
    researchVersion: versionId,
    misspelled: query.data?.words ?? [],
  });
  const errors = issues.filter((f) => f.severity === "error").length;
  const words = lines.reduce((n, l) => n + wordCount(l.text), 0);
  const seconds = Math.round((words * 60) / settings.wordsPerMinute);
  const [min, max] = scriptRange(project.brief.format, settings);
  const reasonRequired = issues.some(
    (f) => f.severity === "warning" && (reasons[f.id]?.trim().length ?? 0) < 3,
  );
  const current = lines.find((l) => l.id === active);
  const index = lines.findIndex((l) => l.id === active);
  function focus(id: string) {
    setActive(id);
    requestAnimationFrame(() => {
      input.current?.focus({ preventScroll: true });
      input.current?.scrollIntoView({ block: "center" });
    });
  }
  function change(updated: ScriptLine[]) {
    setDraft({ ...draft, lines: updated });
    setReasons({});
  }
  function update(patch: Partial<ScriptLine>) {
    change(lines.map((l) => (l.id === active ? { ...l, ...patch } : l)));
  }
  function add(value: string) {
    const term = value.trim().toLowerCase();
    if (!term) return;
    language.mutate(
      { ...settings, dictionary: [...new Set([...settings.dictionary, term])] },
      { onSuccess: () => setWord("") },
    );
  }
  const blocked = waiting || query.isError || !!errors || reasonRequired || language.isPending;
  return (
    <div className="grid min-w-0 gap-4 text-14">
      <div className="flex flex-wrap items-center justify-between gap-3 border-y border-rule py-3">
        <p className="tabular-nums">
          <strong className="text-16">
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
          </strong>{" "}
          <span className="ml-2 text-text-2">
            {words} words at {settings.wordsPerMinute} wpm
          </span>
        </p>
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={show}
          className={cn(errors > 0 && "text-red")}
          onClick={() => setShow(!show)}
        >
          {errors} {errors === 1 ? "error" : "errors"}, {issues.length - errors}{" "}
          {issues.length - errors === 1 ? "warning" : "warnings"}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {locked ? (
          <Button
            onClick={() =>
              // design-lint-allow filler-copy: The API action removes the script lock.
              action.mutate({ kind: "script", action: "unlock", body: { version: step.version } })
            }
            loading={action.isPending}
          >
            Remove script lock
          </Button>
        ) : dirty ? (
          <>
            <Button
              variant="primary"
              loading={action.isPending}
              onClick={() =>
                action.mutate({
                  kind: "script",
                  action: "versions",
                  body: { version: step.version, content: draft },
                })
              }
            >
              Save script
            </Button>
            <Button
              variant="ghost"
              disabled={action.isPending}
              onClick={() => {
                setDraft(original);
                setActive("");
                setReasons({});
              }}
            >
              Discard edits
            </Button>
          </>
        ) : step.state === "awaiting_review" ? (
          <Button
            variant="primary"
            loading={action.isPending}
            disabled={blocked}
            onClick={() =>
              action.mutate({
                kind: "script",
                action: "approve",
                body: {
                  version: step.version,
                  reasons: Object.fromEntries(issues.map((f) => [f.id, reasons[f.id] ?? ""])),
                },
              })
            }
          >
            Approve and lock
          </Button>
        ) : step.state === "approved" ? (
          <Button
            onClick={() =>
              action.mutate({ kind: "script", action: "reopen", body: { version: step.version } })
            }
          >
            Return to review
          </Button>
        ) : null}
        {!locked && (
          <Button variant="ghost" onClick={() => setShow(true)}>
            Review checks
          </Button>
        )}
        {waiting && (
          <span role="status" className="text-13 text-text-2">
            Checking spelling…
          </span>
        )}
        {query.isError && <Button onClick={() => void query.refetch()}>Retry spell-check</Button>}
      </div>
      {show && (
        <div className="grid min-w-0 gap-3 border-b border-rule pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-16 font-semibold">Script checks</h3>
            <Button size="sm" variant="ghost" onClick={() => setShow(false)}>
              Close checks
            </Button>
          </div>
          <p className="text-13 text-text-2">
            Target {Math.ceil((min * settings.wordsPerMinute) / 60)}–
            {Math.floor((max * settings.wordsPerMinute) / 60)} words. Fix errors and explain any
            warnings you keep.
          </p>
          {!issues.length && !waiting && !query.isError && <p>All checks passed.</p>}
          {issues.map((f) => (
            <div key={f.id} className="grid min-w-0 gap-2 border-t border-rule pt-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="min-w-0 text-left wrap-anywhere hover:underline"
                  onClick={() => focus(f.lineId)}
                >
                  <span className={f.severity === "error" ? "text-red" : "text-blue"}>
                    Line {lines.findIndex((l) => l.id === f.lineId) + 1}
                  </span>{" "}
                  {f.message}
                </button>
                {f.word && !locked && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={language.isPending}
                    onClick={() => add(f.word!)}
                  >
                    Add to dictionary
                  </Button>
                )}
              </div>
              {!locked && !dirty && f.severity === "warning" && (
                <input
                  className={field}
                  aria-label={"Reason for " + f.message}
                  placeholder="Why keep this wording?"
                  maxLength={200}
                  value={reasons[f.id] ?? ""}
                  onChange={(e) => setReasons({ ...reasons, [f.id]: e.target.value })}
                />
              )}
            </div>
          ))}
        </div>
      )}
      {!locked && (
        <details className="text-13">
          <summary className="cursor-pointer text-text-2">
            Workspace dictionary and spelling
          </summary>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <select
              aria-label="Spelling variant"
              className="h-9 rounded-control border border-rule-strong bg-panel-2 px-2"
              value={settings.spellingVariant}
              disabled={language.isPending}
              onChange={(e) =>
                language.mutate({
                  ...settings,
                  spellingVariant: e.target.value === "american" ? "american" : "british",
                })
              }
            >
              <option value="british">British English</option>
              <option value="american">American English</option>
            </select>
            <input
              value={word}
              maxLength={64}
              aria-label="Dictionary word"
              className={cn(field, "max-w-52")}
              onChange={(e) => setWord(e.target.value)}
            />
            <Button disabled={language.isPending || !word.trim()} onClick={() => add(word)}>
              Add word
            </Button>
          </div>
          {settings.dictionary.map((w) => (
            <Button
              key={w}
              size="sm"
              variant="ghost"
              disabled={language.isPending}
              onClick={() =>
                language.mutate({
                  ...settings,
                  dictionary: settings.dictionary.filter((x) => x !== w),
                })
              }
            >
              Remove {w}
            </Button>
          ))}
        </details>
      )}
      {language.error && (
        <p role="alert" className="text-red">
          {language.error.message}
        </p>
      )}
      {draft.researchVersion !== versionId && !locked && (
        <Button
          className="justify-self-start"
          onClick={() =>
            setDraft({
              ...draft,
              researchVersion: versionId,
              lines: lines.map((l) => ({ ...l, facts: [] })),
            })
          }
        >
          Clear old citations and link current research
        </Button>
      )}
      <ol aria-label="Script lines" className="min-w-0 divide-y divide-rule border-y border-rule">
        {lines.map((line, i) => {
          const selected = line.id === active;
          const findings = issues.filter((f) => f.lineId === line.id);
          return (
            <li key={line.id} className={cn("min-w-0 py-3", selected && "bg-blue-wash")}>
              {(i === 0 || line.section !== lines[i - 1]?.section) && (
                <h3 className="mb-2 px-3 text-14 font-semibold wrap-anywhere">
                  {line.section || "Untitled section"}
                </h3>
              )}
              <div className="grid min-w-0 grid-cols-[2rem_minmax(0,1fr)] gap-x-2 px-2 sm:grid-cols-[3rem_minmax(0,1fr)]">
                <span className="pt-1 text-center text-13 tabular-nums text-text-2">{i + 1}</span>
                <div className="grid min-w-0 gap-2">
                  {selected ? (
                    <textarea
                      ref={input}
                      aria-label={"Narration line " + (i + 1)}
                      className={cn(field, "min-h-24 resize-y leading-relaxed")}
                      value={line.text}
                      maxLength={400}
                      readOnly={locked}
                      onChange={(e) => update({ text: e.target.value })}
                    />
                  ) : (
                    <button
                      className="py-1 text-left text-16 leading-relaxed wrap-anywhere hover:text-blue"
                      onClick={() => focus(line.id)}
                    >
                      {line.text || "Write a line…"}
                    </button>
                  )}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-13 text-text-2">
                    <span className="tabular-nums">
                      {spokenSeconds(line.text, settings.wordsPerMinute).toFixed(1)} s
                    </span>
                    <span className="wrap-anywhere">{line.job}</span>
                    {line.surprise && <span>Surprise</span>}
                    {findings.length > 0 && (
                      <button
                        className={
                          findings.some((f) => f.severity === "error") ? "text-red" : "text-blue"
                        }
                        onClick={() => {
                          setShow(true);
                          focus(line.id);
                        }}
                      >
                        {findings.length} {findings.length === 1 ? "finding" : "findings"}
                      </button>
                    )}
                    {selected && (
                      <button className="text-blue" onClick={() => setActive("")}>
                        Done
                      </button>
                    )}
                  </div>
                  {selected && current && (
                    <>
                      {findings.map((f) => (
                        <p key={f.id} className="text-13 text-text-2 wrap-anywhere">
                          {f.message}
                        </p>
                      ))}
                      <LineTools
                        line={current}
                        projectId={project.id}
                        input={input}
                        facts={facts}
                        locked={locked}
                        only={lines.length === 1}
                        update={update}
                        insert={() => {
                          if (lines.length >= 300) return;
                          const id = crypto.randomUUID();
                          change(insertScriptLine(lines, index, id));
                          focus(id);
                        }}
                        remove={() => {
                          change(lines.filter((l) => l !== current));
                          setActive("");
                        }}
                      />
                    </>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {!locked && !dirty && (
        <details>
          <summary className="cursor-pointer text-text-2">Write a new draft</summary>
          <Generate {...{ project, step, action }} />
        </details>
      )}
    </div>
  );
}

function Generate({ step, action }: Pick<StoryProps, "project" | "step" | "action">) {
  const [note, setNote] = useState("");
  return (
    <div className="grid gap-3 py-4">
      <p className="max-w-[66ch] text-14">
        The Script model keeps your chosen opening and writes narration from the approved beats and
        checked research.
      </p>
      <label className="grid gap-1 type-label">
        Writing notes (optional)
        <textarea
          rows={2}
          className={field}
          maxLength={1000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <Button
        className="justify-self-start"
        variant="primary"
        loading={action.isPending}
        onClick={() =>
          action.mutate({ kind: "script", action: "run", body: { version: step.version, note } })
        }
      >
        Write script
      </Button>
    </div>
  );
}

export function ScriptPanel(props: StoryProps) {
  const { step, project } = props;
  const { query, save } = useScriptSettings();
  const research = project.steps.find((s) => s.kind === "research")?.current;
  const parsed = scriptContentSchema.safeParse(step.current?.content);
  const source = researchContentSchema.safeParse(research?.content);
  if (!step.current) return <Generate {...props} />;
  if (!parsed.success || !source.success || !research)
    return <p role="alert">This version can’t be read. Restore an earlier version.</p>;
  if (query.isPending) return <p role="status">Loading script settings…</p>;
  if (query.isError)
    return <Button onClick={() => void query.refetch()}>Retry loading script settings</Button>;
  return (
    <Editor
      {...props}
      initial={parsed.data}
      facts={source.data.facts}
      versionId={research.id}
      settings={query.data}
      language={save}
    />
  );
}
