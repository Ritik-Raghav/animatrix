import { useState } from "react";
import { Download, Check } from "lucide-react";
import {
  publishingSchema,
  publishingFiles,
  renderSchema,
  soundSchema,
  timelineSchema,
  scriptSettings,
  stampChapter,
  type PublishingKit,
} from "@animatrix/shared";
import type { StoryProps } from "./story-panel";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { field } from "../providers/components/add-key-dialog";
import { Notice } from "../providers/components/notice";
import { useSpelling } from "./script-api";

function Review({ project, step, action, initial }: { initial: PublishingKit } & StoryProps) {
  const [kit, set] = useState(initial);
  const [tab, show] = useState("Title and cover");
  const [broken, fail] = useState(false);
  const [note, edit] = useState("");
  const version = step.version;
  const dirty = JSON.stringify(kit) !== JSON.stringify(initial);
  const locked = step.state === "approved";
  const path = (file: string) =>
    "/api/v1/workspaces/current/projects/" +
    project.id +
    "/publish/" +
    file +
    "?v=" +
    step.current?.id;
  const body = (kind: string) => project.steps.find((s) => s.kind === kind)?.current?.content;
  const timeline = timelineSchema.parse(body("timeline"));
  const render = renderSchema.parse(body("render"));
  const seconds = render.frames / render.fps;
  const { description, subs, chapters, problem } = publishingFiles(
    kit,
    timeline,
    seconds,
    soundSchema.parse(body("sound")).used,
  );
  const texts =
    [
      ...kit.titles.map((t) => t.title),
      ...kit.thumbnails.map((t) => t.words),
      description,
      ...subs.cues.map((c) => c.text),
    ]
      .join(" ")
      .match(/[\s\S]{1,400}(?=\s|$)/g) ?? [];
  const { query, waiting } = useSpelling(texts, scriptSettings({}));
  const valid = publishingSchema.safeParse(kit).success;
  const selected = kit.titles[kit.titleIndex]!;
  const update = (key: "intro" | "subscribe" | "hashtags" | "zone" | "idea", label: string) => (
    <label className="grid gap-1 text-14">
      {label}
      <textarea
        disabled={locked}
        className={field}
        rows={key === "intro" ? 4 : key === "subscribe" ? 2 : 1}
        value={kit[key]}
        onChange={(e) => set({ ...kit, [key]: e.target.value })}
      />
    </label>
  );
  return (
    <div className="grid min-w-0 gap-4 text-14">
      <div className="flex flex-wrap gap-x-5 border-b border-rule">
        {["Title and cover", "Description", "Captions"].map((t) => (
          <button
            key={t}
            aria-pressed={t === tab}
            className={cn(
              "min-h-11 border-b-2",
              tab === t
                ? "border-blue font-medium text-blue"
                : "border-transparent text-text-2 hover:text-text",
            )}
            onClick={() => show(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === "Title and cover" ? (
        <>
          <fieldset className="min-w-0">
            <legend className="mb-2 font-medium">Phone preview</legend>
            <div className="flex flex-wrap gap-4">
              {kit.thumbnails.map((t, i) => (
                <label
                  key={i}
                  className="grid w-[168px] max-w-full cursor-pointer content-start gap-1.5"
                >
                  <span
                    className={cn(
                      "relative block aspect-video bg-stage",
                      i === kit.thumbnailIndex && "outline-2 outline-offset-2 outline-blue",
                    )}
                  >
                    <img
                      width={168}
                      height={94}
                      src={path("cover-" + i + ".jpg")}
                      alt={t.words}
                      onError={() => fail(true)}
                    />
                    <span className="absolute right-1 bottom-1 bg-frame-badge px-1 text-12 text-frame-badge-text">
                      {stampChapter(Math.floor(seconds))}
                    </span>
                  </span>
                  <span className="line-clamp-2 break-words font-medium">{selected.title}</span>
                  <span className="flex items-center gap-2 text-13 text-text-2">
                    <input
                      aria-label={"Cover " + (i + 1)}
                      name="cover"
                      type="radio"
                      disabled={locked}
                      checked={kit.thumbnailIndex === i}
                      onChange={() => set({ ...kit, thumbnailIndex: i })}
                    />
                    Cover {i + 1}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {broken && (
            <Notice tone="error">
              Cover unavailable. Reload to retry or check the local image tools.
            </Notice>
          )}
          <fieldset className="min-w-0 border-y border-rule">
            <legend className="sr-only">Title options</legend>
            {kit.titles.map((t, i) => (
              <label
                key={i}
                className={cn(
                  "flex cursor-pointer items-start gap-3 border-b border-rule p-3 last:border-0",
                  i === kit.titleIndex ? "bg-panel-2" : "hover:bg-panel-2",
                )}
              >
                <input
                  className="mt-1"
                  name="title"
                  type="radio"
                  checked={kit.titleIndex === i}
                  disabled={locked}
                  onChange={() => set({ ...kit, titleIndex: i })}
                />
                <span className="grid min-w-0 flex-1 gap-0.5 break-words">
                  <span className="font-medium">{t.title}</span>
                  <span className="text-13 text-text-2">{t.reason}</span>
                </span>
                <span className="text-13 tabular-nums text-text-2">{t.title.length}/100</span>
              </label>
            ))}
          </fieldset>
          <label>
            Selected title
            <input
              className={field}
              disabled={locked}
              maxLength={100}
              value={selected.title}
              onChange={(e) =>
                set({
                  ...kit,
                  titles: kit.titles.map((t, i) =>
                    i === kit.titleIndex ? { ...t, title: e.target.value } : t,
                  ),
                })
              }
            />
          </label>
        </>
      ) : tab === "Description" ? (
        <>
          {update("intro", "Opening and journey")}
          <details>
            <summary className="cursor-pointer font-medium">
              Chapter names ({chapters.length} included)
            </summary>
            {kit.chapters.map((c, i) => (
              <label key={i} className="mt-2 flex items-center gap-3">
                {stampChapter(i === 0 ? 0 : Math.floor(timeline.lines[c.line - 1]?.start ?? 0))}
                <input
                  disabled={locked}
                  className={field}
                  value={c.label}
                  onChange={(e) =>
                    set({
                      ...kit,
                      chapters: kit.chapters.map((v, j) =>
                        j === i ? { ...v, label: e.target.value } : v,
                      ),
                    })
                  }
                />
              </label>
            ))}
          </details>
          {!chapters.length && (
            <p>Chapters are omitted unless three sections last at least ten seconds each.</p>
          )}
          {update("idea", "Idea credit (optional)")}
          {update("subscribe", "Subscribe line")}
          {update("hashtags", "Hashtags")}
          <h3 className="font-medium">Upload preview ({description.length}/5000)</h3>
          <p className="whitespace-pre-wrap break-words border-y border-rule py-4">{description}</p>
          {update("zone", "Audience time zone")}
          <p className="text-text-2">
            Suggested upload at 18:00 in {kit.zone}, an evening starting point until you have
            audience data.
          </p>
        </>
      ) : (
        <>
          <h3 className="font-medium">Spoken numbers</h3>
          {kit.numbers.map((m, i) => (
            <div key={i} className="flex min-w-0 items-center gap-2">
              {(["spoken", "display"] as const).map((k) => (
                <input
                  key={k}
                  className={cn(field, "min-w-0")}
                  aria-label={k === "spoken" ? "Spoken phrase" : "Display as"}
                  placeholder={k === "spoken" ? "Two million" : "2 million"}
                  disabled={locked}
                  value={m[k]}
                  onChange={(e) =>
                    set({
                      ...kit,
                      numbers: kit.numbers.map((n, j) =>
                        i === j ? { ...n, [k]: e.target.value } : n,
                      ),
                    })
                  }
                />
              ))}
              {!locked && (
                <Button
                  variant="ghost"
                  onClick={() => set({ ...kit, numbers: kit.numbers.filter((_, j) => i !== j) })}
                >
                  Remove
                </Button>
              )}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            {!locked && (
              <Button
                variant="ghost"
                onClick={() =>
                  set({ ...kit, numbers: [...kit.numbers, { spoken: "", display: "" }] })
                }
              >
                Add number
              </Button>
            )}
            {!dirty &&
              ["srt", "vtt"].map((ext) => (
                <a
                  className="text-blue hover:underline"
                  key={ext}
                  href={path("captions.en." + ext)}
                  download
                >
                  Download {ext.toUpperCase()}
                </a>
              ))}
          </div>
          <div className="max-h-96 overflow-auto border-y border-rule">
            {subs.cues.map((c) => (
              <p key={c.start} className="flex gap-4 border-b border-rule py-2">
                <span className="tabular-nums text-text-2">
                  {stampChapter(Math.floor(c.start / 1000))}
                </span>
                <span className="whitespace-pre-wrap break-words">{c.text}</span>
              </p>
            ))}
          </div>
        </>
      )}
      {waiting ? (
        <p>Checking spelling…</p>
      ) : query.isError ? (
        <Button onClick={() => void query.refetch()}>Retry spell-check</Button>
      ) : (
        !!query.data?.words.length && (
          <Notice>Check the spelling of {query.data.words.join(", ")}</Notice>
        )
      )}
      {(problem || !valid) && (
        <Notice tone="error">
          {problem ?? "Complete the fields before saving. Keep each title within 100 characters."}
        </Notice>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {locked ? (
          <>
            <Button asChild>
              <a href={path("kit.zip")} download>
                <Download aria-hidden />
                Download ZIP
              </a>
            </Button>
            <Button
              variant="ghost"
              onClick={() =>
                action.mutate({ kind: "publish", action: "reopen", body: { version } })
              }
            >
              Reopen kit
            </Button>
          </>
        ) : dirty ? (
          <>
            <Button
              loading={action.isPending}
              disabled={!valid || !!problem}
              onClick={() =>
                action.mutate({
                  kind: "publish",
                  action: "versions",
                  body: { version, content: kit },
                })
              }
            >
              Save changes
            </Button>
            <Button variant="ghost" onClick={() => set(initial)}>
              Discard changes
            </Button>
          </>
        ) : (
          <Button
            loading={action.isPending}
            disabled={!!problem || broken || step.state !== "awaiting_review"}
            onClick={() =>
              action.mutate({
                kind: "publish",
                action: "approve",
                body: { version, choice: kit.titleIndex },
              })
            }
          >
            <Check aria-hidden />
            Approve kit
          </Button>
        )}
        <p className="text-13 text-text-2">
          The ZIP includes your master. Nothing uploads automatically.
        </p>
      </div>
      {!locked && !dirty && (
        <details>
          <summary className="cursor-pointer text-text-2">Request changes</summary>
          <textarea
            className={field}
            aria-label="Revision notes"
            value={note}
            onChange={(e) => edit(e.target.value)}
          />
          <Button
            disabled={!note.trim()}
            onClick={() =>
              action.mutate({ kind: "publish", action: "request-changes", body: { version, note } })
            }
          >
            Rewrite kit
          </Button>
        </details>
      )}
    </div>
  );
}
export function PublishPanel(props: StoryProps) {
  const { step, action } = props;
  const kit = publishingSchema.safeParse(step.current?.content).data;
  if (kit && ["awaiting_review", "approved"].includes(step.state))
    return <Review {...props} initial={kit} />;
  return (
    <div className="grid justify-items-start gap-4 border-y border-rule py-5 text-14">
      <p className="max-w-[62ch]">
        Prepare title options, three illustrated covers and a description using your Publishing kit
        model. Captions follow the approved timing. Review everything before downloading the ZIP.
      </p>
      <Button
        loading={action.isPending}
        onClick={() =>
          action.mutate({ kind: "publish", action: "run", body: { version: step.version } })
        }
      >
        Prepare publishing kit
      </Button>
    </div>
  );
}
