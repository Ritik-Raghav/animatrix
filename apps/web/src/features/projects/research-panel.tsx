import {
  type AutoResearchProvider,
  autoResearchProviderSchema,
  GENRES,
  hasMaterial,
  researchContentSchema,
  researchInputSchema,
  sourceUrl,
  totalSeconds,
  lengthNote,
  type ResearchInput,
  type ResearchContent,
  type ProjectView,
  type StepView,
  type StepKind,
} from "@animatrix/shared";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { field } from "../providers/components/add-key-dialog";
import { Notice } from "../providers/components/notice";
import { usePdf, type useStepAction } from "./project-api";

type Fact = ResearchContent["facts"][number];
type Props = { project: ProjectView; step: StepView; action: ReturnType<typeof useStepAction> };
const clock = (s: number) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");

function Sources({ project, step, action }: Props) {
  const upload = usePdf(project.id);
  const [account, setAccount] = useState<AutoResearchProvider>(() => {
    try {
      return (
        autoResearchProviderSchema.safeParse(localStorage.getItem("animatrix:research-account"))
          .data ?? "claudeCode"
      );
    } catch {
      return "claudeCode";
    }
  });
  const autoBusy = action.isPending && Boolean(action.variables?.body.research?.autoProvider);
  const [pdfs, setPdfs] = useState<ResearchInput["pdfs"]>([]);
  const [links, setLinks] = useState("");
  const [notes, setNotes] = useState("");
  // A story, a how-to or a product video can be outlined from its pitch alone.
  const optional = GENRES[project.brief.genre].research === "flexible";
  const [search, setSearch] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  return (
    <form
      className="grid min-w-0 gap-3 text-14"
      onSubmit={(e) => {
        e.preventDefault();
        const urls = [...new Set(links.trim().split(/\s+/).filter(Boolean))];
        const submitter = e.nativeEvent.submitter;
        const auto = submitter?.getAttribute("value") === "auto";
        const parsed = researchInputSchema.safeParse({
          search: auto || search,
          urls,
          pdfs,
          ...(notes.trim() ? { notes } : {}),
          ...(auto ? { autoProvider: account } : {}),
        });
        if (!parsed.success) {
          setError("Use up to five public HTTP or HTTPS links.");
          return;
        }
        if (!optional && !hasMaterial(parsed.data)) {
          setError("Add a link, a PDF or your notes, or turn on search.");
          return;
        }
        setError("");
        action.mutate({
          kind: "research",
          action: "run",
          body: { version: step.version, research: parsed.data, note },
        });
      }}
    >
      <div className="grid gap-2 border-b border-rule pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Auto research account"
            className="h-11 max-w-full rounded-control border border-rule-strong bg-panel-2 px-3 text-14 text-text sm:h-9"
            value={account}
            onChange={(e) => {
              const next = autoResearchProviderSchema.parse(e.target.value);
              setAccount(next);
              try {
                localStorage.setItem("animatrix:research-account", next);
              } catch {
                /* The selection still works for this session. */
              }
            }}
          >
            <option value="claudeCode">Claude Code</option>
            <option value="codex">Codex</option>
          </select>
          <Button
            type="submit"
            value="auto"
            variant="primary"
            className="pointer-coarse:h-11"
            loading={autoBusy}
            disabled={upload.isPending || action.isPending || search}
          >
            Auto research
          </Button>
        </div>
        <p className="max-w-[68ch] text-13 text-text-2">
          {search
            ? "Turn off Gemini search to use your signed-in account."
            : "Search the web and draft with your signed-in account. Uses your plan allowance with no API fallback. Everything below is optional."}
        </p>
      </div>
      <label className="grid gap-1.5 type-label">
        Source links
        <textarea
          rows={2}
          className={field}
          value={links}
          placeholder="One article URL per line"
          onChange={(e) => setLinks(e.target.value)}
        />
      </label>
      <label className="grid gap-1.5 type-label">
        Your notes
        <textarea
          rows={3}
          className={field}
          value={notes}
          maxLength={20000}
          placeholder="A brief, a product page or a draft, used as a source"
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>
      {pdfs.map((p, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="wrap-anywhere">
            {p.name}, {p.pages.length} pages
          </span>
          <Button
            size="sm"
            variant="ghost"
            type="button"
            onClick={() => setPdfs(pdfs.filter((x) => x !== p))}
          >
            Remove
          </Button>
        </div>
      ))}
      {pdfs.length < 3 && (
        <label className="flex flex-wrap items-center gap-2 text-13 text-text-2">
          PDFs up to 2 MB each
          <input
            type="file"
            accept=".pdf"
            className="min-w-0 max-w-full file:mr-2 file:cursor-pointer file:rounded-control file:border file:border-rule-strong file:px-3 file:py-2 file:text-text"
            disabled={upload.isPending}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) upload.mutate(file, { onSuccess: (p) => setPdfs((prev) => [...prev, p]) });
            }}
          />
        </label>
      )}
      {upload.isPending && <p role="status">Reading pages…</p>}
      {upload.error && <Notice tone="error">{upload.error.message}</Notice>}
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={search}
          className="size-4 accent-blue"
          onChange={(e) => setSearch(e.target.checked)}
        />
        Search the web with Gemini API
      </label>
      {step.current && (
        <label className="grid gap-1 type-label">
          Changes for this draft
          <textarea
            className={field}
            maxLength={1000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
      )}
      <p className="max-w-[68ch] text-13 text-text-2">
        {optional
          ? "Draft with the model set for Research. Without sources, it works from the pitch and marks each claim for you to check."
          : "Draft with the model set for Research."}{" "}
        Gemini search uses an extra API request and may cost more.
      </p>
      {error && <Notice tone="error">{error}</Notice>}
      <Button
        type="submit"
        className="justify-self-start pointer-coarse:h-11"
        loading={action.isPending && !autoBusy}
        disabled={upload.isPending || action.isPending}
        variant="secondary"
      >
        {step.current ? "Research again" : "Draft research"}
      </Button>
    </form>
  );
}

function FactEditor({
  fact,
  busy,
  save,
  cancel,
}: {
  fact: Fact;
  busy: boolean;
  save: (f: Fact) => void;
  cancel: () => void;
}) {
  const [draft, setDraft] = useState(fact);
  const [url, setUrl] = useState(typeof fact.source === "string" ? fact.source : "");
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="grid gap-3 border-y border-rule py-4"
      onSubmit={(e) => {
        e.preventDefault();
        const source = url.trim() || (typeof fact.source === "string" ? null : fact.source);
        if (typeof source === "string" && !sourceUrl.safeParse(source).success) {
          setError("Enter a public HTTP or HTTPS link.");
          return;
        }
        if (!draft.claim.trim() || (source && !draft.quote.trim())) {
          setError(source ? "Include a claim and a quotation." : "Include a claim.");
          return;
        }
        const changed =
          source !== fact.source ||
          draft.claim !== fact.claim ||
          draft.value !== fact.value ||
          draft.quote !== fact.quote;
        save({
          ...draft,
          source,
          verifiedBy: draft.disputed
            ? "unverified"
            : verified
              ? "user"
              : changed
                ? "unverified"
                : fact.verifiedBy,
        });
      }}
    >
      {(["claim", "value", "quote"] as const).map((key) => (
        <label key={key} className="grid gap-1 type-label">
          {{ claim: "Claim", value: "Value", quote: "Source quote" }[key]}
          <textarea
            className={field}
            rows={key === "value" ? 1 : 2}
            maxLength={key === "value" ? 250 : 1000}
            required={key === "claim" || (key === "quote" && fact.source !== null)}
            value={draft[key]}
            onChange={(e) => {
              setDraft({ ...draft, [key]: e.target.value });
              setVerified(false);
            }}
          />
        </label>
      ))}
      <label className="grid gap-1 type-label">
        Source URL
        <input
          type="url"
          className={field}
          required={typeof fact.source === "string"}
          placeholder={
            fact.source && typeof fact.source !== "string"
              ? fact.source.name + ", page " + fact.source.page
              : ""
          }
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setVerified(false);
          }}
        />
      </label>
      <div className="flex flex-wrap gap-5 text-14">
        <label>
          <input
            type="checkbox"
            className="accent-blue"
            checked={draft.disputed}
            onChange={(e) => {
              setDraft({ ...draft, disputed: e.target.checked });
              setVerified(false);
            }}
          />{" "}
          Disputed
        </label>
        <label>
          <input
            type="checkbox"
            className="accent-blue"
            disabled={draft.disputed}
            checked={verified}
            onChange={(e) => setVerified(e.target.checked)}
          />{" "}
          I verified this fact
        </label>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" loading={busy}>
          Save fact
        </Button>
        <Button type="button" onClick={cancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Review({
  content,
  step,
  action,
  brief,
}: {
  brief: ProjectView["brief"];
  content: ResearchContent;
  step: StepView;
  action: Props["action"];
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const approved = step.state === "approved";
  const fact = editing === null ? null : content.facts[editing];
  if (fact)
    return (
      <FactEditor
        fact={fact}
        busy={action.isPending}
        cancel={() => setEditing(null)}
        save={(next) =>
          action.mutate(
            {
              action: "versions",
              kind: "research",
              body: {
                version: step.version,
                content: {
                  ...content,
                  facts: content.facts.map((f, i) => (i === editing ? next : f)),
                },
              },
            },
            { onSuccess: () => setEditing(null) },
          )
        }
      />
    );
  const length = lengthNote(totalSeconds(content), brief);
  const story = [
    ["Idea", content.idea],
    ["Destination", content.destination],
    ["Progress on screen", content.progress],
  ].filter((n): n is [string, string] => Boolean(n[1]));
  const packaging = [
    ["Titles", content.titles],
    ["Thumbnails", content.thumbnails],
  ].filter((n): n is [string, string[]] => Boolean(n[1]?.length));
  return (
    <div className="grid min-w-0 gap-4 wrap-anywhere">
      {content.warnings.map((w, i) => (
        <Notice key={i}>{w}</Notice>
      ))}
      {(story.length > 0 || packaging.length > 0) && (
        <dl className="grid gap-4 border-b border-rule pb-4 text-14 sm:grid-cols-2">
          {story.map(([label, text]) => (
            <div key={label} className={label === "Idea" ? "sm:col-span-2" : undefined}>
              <dt className="type-label text-text-2">{label}</dt>
              <dd className={cn("mt-1 max-w-[68ch]", label === "Idea" && "text-16")}>{text}</dd>
            </div>
          ))}
          {packaging.map(([label, items]) => (
            <div key={label}>
              <dt className="type-label text-text-2">{label}</dt>
              <dd>
                <ul className="mt-1 grid list-disc gap-1 pl-5 marker:text-text-2">
                  {items.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div>
        <h3 className="text-16 font-semibold">Facts</h3>
        <p className="mt-1 text-13 text-text-2">
          {content.facts.length
            ? "A quote match checks the wording. Review whether it supports the claim."
            : "None: this one is invented from start to finish."}
        </p>
      </div>
      <table
        hidden={!content.facts.length}
        className="w-full table-fixed border-y border-rule text-left text-14"
      >
        <thead className="hidden text-13 text-text-2 sm:table-header-group">
          <tr>
            <th className="w-[36%] py-2 font-medium">Claim and value</th>
            <th className="w-[40%] font-medium">Evidence</th>
            <th className="font-medium">Review</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule">
          {content.facts.map((f, i) => (
            <tr key={i} className="grid gap-2 py-4 align-top sm:table-row">
              <td className="pr-3 sm:py-4">
                <p className="font-medium">{f.claim}</p>
                <p className="mt-1 tabular-nums text-text-2">{f.value}</p>
              </td>
              <td className="pr-3 sm:py-4">
                {f.quote && <q>{f.quote}</q>}
                <p className={cn("text-13 text-text-2", f.quote && "mt-1")}>
                  {f.source === null ? (
                    "No source yet"
                  ) : typeof f.source === "string" ? (
                    <a
                      className="text-blue hover:underline"
                      href={f.source}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {new URL(f.source).hostname}
                    </a>
                  ) : (
                    f.source.name + ", p. " + f.source.page
                  )}
                </p>
              </td>
              <td className="text-13 sm:py-4">
                <p>
                  {f.disputed
                    ? "Disputed"
                    : f.verifiedBy === "user"
                      ? "Verified by you"
                      : f.verifiedBy === "ai"
                        ? "AI quote match"
                        : "Unverified"}
                </p>
                <p className="text-text-2">
                  {f.confidence === "high" ? "High" : f.confidence === "medium" ? "Medium" : "Low"}{" "}
                  confidence
                </p>
                {!approved && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="-ml-3 mt-1 text-blue pointer-coarse:h-11"
                    onClick={() => setEditing(i)}
                  >
                    Edit fact
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="mt-2 flex justify-between text-16 font-semibold">
        Outline<span className="tabular-nums">{clock(totalSeconds(content))}</span>
      </h3>
      <ol className="divide-y divide-rule border-y border-rule">
        {content.acts.map((act, i) => (
          <li key={i} className="grid grid-cols-[auto_1fr_auto] gap-3 py-3 text-14">
            <span className="text-text-2">{i + 1}</span>
            <div>
              <h4 className="font-medium">{act.title}</h4>
              <p className="mt-1 text-text-2">{act.summary}</p>
              {act.visuals && (
                <p className="mt-1 text-13 text-text-2">
                  <span className="font-medium text-text">Visuals:</span> {act.visuals}
                </p>
              )}
            </div>
            <span className="tabular-nums">{clock(act.seconds)}</span>
          </li>
        ))}
      </ol>
      {length && <Notice>{length}</Notice>}
      {(approved || step.state === "awaiting_review") && (
        <Button
          className="justify-self-start pointer-coarse:h-11"
          variant={approved ? "secondary" : "primary"}
          loading={action.isPending}
          onClick={() =>
            action.mutate({
              kind: "research",
              action: approved ? "reopen" : "approve",
              body: { version: step.version },
            })
          }
        >
          {approved ? "Reopen research" : "Approve research"}
        </Button>
      )}
    </div>
  );
}

export function ResearchPanel(props: Props & { onOpen: (kind: StepKind) => void }) {
  const { step, action, project } = props;
  const parsed = researchContentSchema.safeParse(step.current?.content);
  return (
    <>
      {parsed.success ? (
        <Review
          key={step.version}
          step={step}
          action={action}
          content={parsed.data}
          brief={project.brief}
        />
      ) : step.current ? (
        <Notice tone="error">
          This version can’t be read. Restore another version or draft again.
        </Notice>
      ) : null}
      {step.state === "approved" && (
        <Button className="mt-3" variant="primary" onClick={() => props.onOpen("hooks")}>
          Go to Hook lab
        </Button>
      )}
      {step.state !== "approved" && (
        <details open={!step.current} className="mt-4 min-w-0 border-t border-rule py-4">
          <summary className="mb-4 cursor-pointer text-16 font-semibold">
            {step.current ? "Research again" : "Sources"}
          </summary>
          <Sources {...props} />
        </details>
      )}
    </>
  );
}
