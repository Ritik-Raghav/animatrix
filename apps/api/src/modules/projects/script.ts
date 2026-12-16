import nspell from "nspell";
import type { Database } from "@animatrix/db";
import {
  scriptSettings,
  scriptWords,
  scriptSettingsSchema,
  scriptContentSchema,
  lintScript,
  researchContentSchema,
  projectBriefSchema,
  type ScriptSettings,
} from "@animatrix/shared";
import { z } from "zod";
import type { ProjectRow } from "./views";
import { HttpError } from "../../errors";

const engines = new Map<string, Promise<ReturnType<typeof nspell>>>();
async function dictionary(variant: ScriptSettings["spellingVariant"]) {
  const { default: data } = await (variant === "british"
    ? import("dictionary-en-gb")
    : import("dictionary-en"));
  return nspell(Buffer.from(data.aff), Buffer.from(data.dic));
}
export async function spelling(texts: string[], settings: ScriptSettings) {
  const variant = settings.spellingVariant;
  const pending = engines.get(variant) ?? dictionary(variant);
  engines.set(variant, pending);
  const engine = await pending;
  const allowed = new Set(settings.dictionary.map((w) => w.toLowerCase()));
  const unknown = new Set<string>();
  for (const word of new Set(texts.flatMap(scriptWords))) {
    if (word.length <= 64 && !allowed.has(word.toLowerCase()) && !engine.correct(word))
      unknown.add(word.toLowerCase());
  }
  return [...unknown];
}
export async function settingsOf(db: Database, workspaceId: string) {
  const row = await db.workspace.findUniqueOrThrow({
    where: { id: workspaceId },
    select: { profile: true },
  });
  return scriptSettings(row.profile);
}
export const languageSchema = scriptSettingsSchema
  .pick({ dictionary: true, spellingVariant: true })
  .required();
export async function saveLanguage(db: Database, workspaceId: string, body: unknown) {
  const patch = languageSchema.parse(body);
  const profile = z.record(z.string(), z.unknown()).parse(
    (
      await db.workspace.findUniqueOrThrow({
        where: { id: workspaceId },
        select: { profile: true },
      })
    ).profile,
  );
  const updated = await db.workspace.update({
    where: { id: workspaceId },
    data: { profile: { ...profile, ...patch } },
  });
  return scriptSettings(updated.profile);
}
export async function checkApproval(
  db: Database,
  workspaceId: string,
  row: ProjectRow,
  content: unknown,
  reasons: Record<string, string>,
) {
  const research = row.steps.find((s) => s.kind === "research")?.artefacts[0]?.currentVersion;
  if (!research || row.steps.find((s) => s.kind === "beats")?.state !== "approved")
    throw HttpError.conflict("Approve the current beat sheet first.");
  const script = scriptContentSchema.parse(content);
  const settings = await settingsOf(db, workspaceId);
  const issues = lintScript(script, {
    settings,
    format: projectBriefSchema.parse(row.brief).format,
    researchVersion: research.id,
    facts: researchContentSchema.parse(research.content).facts,
    misspelled: await spelling(
      script.lines.map((l) => l.text),
      settings,
    ),
  });
  const error = issues.find((f) => f.severity === "error");
  if (error) throw HttpError.validation([], error.message);
  if (issues.some((f) => !Object.hasOwn(reasons, f.id)))
    throw HttpError.validation([], "Resolve every warning or give a reason for keeping it.");
  return { ...script, review: Object.fromEntries(issues.map((f) => [f.id, reasons[f.id]!])) };
}
