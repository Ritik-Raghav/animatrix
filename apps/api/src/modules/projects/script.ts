import nspell from "nspell";
import type { Database } from "@animatrix/db";
import {
  scriptSettings,
  scriptWords,
  scriptSettingsSchema,
  scriptContentSchema,
  lintScript,
  GENRES,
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
async function engineFor(variant: ScriptSettings["spellingVariant"]) {
  const pending = engines.get(variant) ?? dictionary(variant);
  engines.set(variant, pending);
  return pending;
}
/** spellcheck.py's findings: words the workspace's English dictionary doesn't know. */
export async function spelling(texts: string[], settings: ScriptSettings) {
  const engine = await engineFor(settings.spellingVariant);
  const allowed = new Set(settings.dictionary.map((w) => w.toLowerCase()));
  const unknown = new Set<string>();
  for (const word of new Set(texts.flatMap(scriptWords))) {
    if (word.length <= 64 && !allowed.has(word.toLowerCase()) && !engine.correct(word))
      unknown.add(word.toLowerCase());
  }
  return [...unknown];
}
/** Capitalised words the dictionary knows only with a capital: names (script_lint's hunspell check). */
export async function properNouns(texts: string[], settings: ScriptSettings) {
  const engine = await engineFor(settings.spellingVariant);
  const names = new Set<string>();
  for (const word of new Set(texts.flatMap(scriptWords)))
    if (/^[A-Z][a-z]/.test(word) && engine.correct(word) && !engine.correct(word.toLowerCase()))
      names.add(word.toLowerCase());
  return [...names];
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
/**
 * Approval is the creator's call (PLAYBOOK step 2c: "Approve or edit the script. It's locked
 * after this."). The checks run and are recorded with any notes, but never block it.
 */
export async function checkApproval(
  db: Database,
  workspaceId: string,
  row: ProjectRow,
  content: unknown,
  notes: Record<string, string>,
) {
  if (row.steps.find((s) => s.kind === "beats")?.state !== "approved")
    throw HttpError.conflict("Approve the current beat sheet first.");
  const script = scriptContentSchema.parse(content);
  const settings = await settingsOf(db, workspaceId);
  const texts = script.lines.map((l) => l.text);
  const { format, length, genre } = projectBriefSchema.parse(row.brief);
  const findings = lintScript(script, {
    settings,
    format,
    length,
    rules: GENRES[genre].lint,
    misspelled: await spelling(texts, settings),
    properNouns: await properNouns(texts, settings),
  });
  return {
    ...script,
    review: {
      checkedAt: new Date().toISOString(),
      findings: findings.map((f) => ({
        code: f.code,
        severity: f.severity,
        lineId: f.lineId,
        message: f.message,
        ...(notes[f.id]?.trim() ? { note: notes[f.id]!.trim() } : {}),
      })),
    },
  };
}
