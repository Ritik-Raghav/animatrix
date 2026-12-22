import {
  adapterForCredential,
  LLM_REGISTRY,
  asData,
  costMicros,
  researchPrompt,
  researchSearchPrompt,
  RESEARCH_PROMPT_VERSION,
  runWithFallback,
} from "@animatrix/ai";
import {
  GENRES,
  hasMaterial,
  NOTES_SOURCE,
  scriptRange,
  pitchesContentSchema,
  researchDraftSchema,
  researchContentSchema,
  sourceUrl,
  type ResearchContent,
  type ProjectBrief,
  type LlmJobData,
} from "@animatrix/shared";
import { stageChain, JobFailure, type LlmProcessorDeps } from "./llm";
import { directionFor } from "../direction";
import { noProgress, type Progress } from "../progress";
import { fetchSource, matchesQuote } from "./sources";

type Evidence = { source: ResearchContent["facts"][number]["source"]; text: string };
function fail(message: string): never {
  throw new JobFailure({ code: "research", message });
}

async function accountChain(
  deps: LlmProcessorDeps,
  data: Extract<LlmJobData, { kind: "step_run" }>,
  provider: "claudeCode" | "codex",
) {
  if (!data.allowCli) fail("Start Auto research on the computer where you signed in.");
  const credential = await deps.db.providerCredential.findFirst({
    where: { workspaceId: data.workspaceId, provider, kind: "llm" },
  });
  if (!credential) fail("Reconnect the selected account on AI providers.");
  return [
    {
      provider,
      model: LLM_REGISTRY[provider].defaultModel!,
      adapter: adapterForCredential(credential, deps),
    },
  ];
}

export async function generateResearch(
  deps: LlmProcessorDeps,
  data: Extract<LlmJobData, { kind: "step_run" }>,
  brief: ProjectBrief,
  signal: AbortSignal,
  bar: Progress = noProgress,
) {
  const { direction, settings } = await directionFor(deps.db, data.workspaceId, brief, "research");
  // Factual genres need evidence. A story, a how-to or a product video can start from the pitch
  // alone: its claims then stay unverified until the creator checks them.
  const flexible = GENRES[brief.genre].research === "flexible";
  const input = data.research ?? { search: false, urls: [], pdfs: [] };
  if (!flexible && !hasMaterial(input)) fail("Add a link, a PDF or your notes, or enable search.");
  const step = await deps.db.step.findUniqueOrThrow({
    where: { projectId_kind: { projectId: data.projectId, kind: "pitches" } },
    include: { artefacts: { include: { currentVersion: true } } },
  });
  const version = step.artefacts[0]?.currentVersion;
  const pitch = pitchesContentSchema.parse(version?.content).pitches[version?.choice ?? 0];
  if (!pitch || step.state !== "approved") fail("Approve a pitch first.");
  // An explicit account overrides the entire stage chain, including paid fallbacks.
  const account = input.autoProvider;
  const chain = account
    ? await accountChain(deps, data, account)
    : await stageChain(deps, data, "research");
  const started = performance.now();
  const warnings: string[] = [];
  const evidence: Evidence[] = [];
  const links = new Set(input.urls);
  if (input.search) {
    bar.phase("Searching the web for sources", 5, 30, 60);
    const first = chain[0]!;
    if (!account && first.provider !== "gemini")
      fail("Choose Gemini API for Research or turn off web search.");
    const search = await first.adapter.generateText(
      {
        model: first.model,
        webSearch: true,
        messages: [
          {
            role: "user",
            content: researchSearchPrompt(direction) + asData("pitch", JSON.stringify(pitch)),
          },
        ],
      },
      signal,
    );
    await deps.db.usageRecord.create({
      data: {
        jobId: data.jobId,
        provider: first.provider,
        model: search.model,
        ...search.usage,
        costMicros: BigInt(costMicros(first.provider, first.model, search.usage)),
      },
    });
    for (const url of search.sourceUrls?.slice(0, 5) ?? [])
      if (sourceUrl.safeParse(url).success) links.add(url);
    if (links.size === input.urls.length) warnings.push("Search returned no new links.");
  }
  bar.phase(`Reading ${links.size} ${links.size === 1 ? "source" : "sources"}`, 30, 40);
  let read = 0;
  const pages = await Promise.allSettled(
    [...links].map((url) =>
      fetchSource(url, signal).finally(() => bar.fraction(++read / links.size)),
    ),
  );
  signal.throwIfAborted();
  pages.forEach((page, i) => {
    if (page.status === "fulfilled") evidence.push(page.value);
    else warnings.push("Couldn’t read " + new URL([...links][i]!).hostname + ".");
  });
  for (const pdf of input.pdfs)
    pdf.pages.forEach((text, i) => {
      if (text.trim()) evidence.push({ source: { name: pdf.name, page: i + 1 }, text });
    });
  if (input.notes) evidence.push({ source: { name: NOTES_SOURCE, page: 1 }, text: input.notes });
  if (!evidence.length && !flexible)
    fail(
      account
        ? "No readable web sources. Try the other account or add public links or a PDF."
        : "No readable sources. Try a public article or upload a text PDF.",
    );
  bar.phase("Drafting the facts and the outline", 40, 95, 150);
  const range = scriptRange(brief, settings);
  const material = asData(
    "material",
    JSON.stringify({
      pitch,
      brief,
      note: data.note,
      sources: evidence.map(({ text }, i) => ({ id: i + 1, text })),
    }),
  );
  const { link, result, attempts } = await runWithFallback(
    chain,
    (l) =>
      l.adapter.generateStructured(
        {
          model: l.model,
          system: researchPrompt(direction, range),
          messages: [{ role: "user", content: material }],
        },
        researchDraftSchema,
        signal,
      ),
    signal,
  );
  const facts = result.data.facts.flatMap((f) => {
    const page = evidence[f.source - 1];
    if (!page)
      return flexible
        ? [{ ...f, quote: "", source: null, verifiedBy: "unverified", disputed: false }]
        : [];
    return [
      {
        ...f,
        source: page.source,
        verifiedBy: matchesQuote(page.text, f.quote) ? "ai" : "unverified",
        disputed: false,
      },
    ];
  });
  if (facts.length < result.data.facts.length)
    warnings.push("Omitted claims with unknown sources.");
  // The length rule is shown on the outline, never enforced: the creator
  // decides (PLAYBOOK section 12).
  const { idea, destination, progress, titles, thumbnails, acts } = result.data;
  const outline = { idea, destination, progress, titles, thumbnails, acts };
  const parsed = researchContentSchema.safeParse({
    ...outline,
    facts: facts.slice(0, 60),
    acts: outline.acts.map((a) => ({
      ...a,
      seconds: Math.min(840, Math.max(1, Math.round(a.seconds))),
    })),
    warnings,
  });
  if (!parsed.success || (!flexible && !parsed.data.facts.length))
    fail(
      flexible
        ? "The model didn’t return a usable outline. Try again, or add your notes."
        : "The model didn’t return usable sourced facts and acts. Try again with more evidence.",
    );
  const unsourced = parsed.data.facts.filter((f) => f.source === null).length;
  if (unsourced)
    parsed.data.warnings.push(
      `${unsourced} ${unsourced === 1 ? "claim has" : "claims have"} no source. Check ${unsourced === 1 ? "it" : "them"} before the script uses ${unsourced === 1 ? "it" : "them"}.`,
    );
  return {
    research: parsed.data,
    usage: result.usage,
    model: result.model,
    provider: link.provider,
    promptVersion: RESEARCH_PROMPT_VERSION,
    durationMs: Math.round(performance.now() - started),
    costMicros: costMicros(link.provider, link.model, result.usage),
    warnings,
    attempts,
  };
}
