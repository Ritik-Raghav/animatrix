import { z } from "zod";
import { SchemaError } from "./errors";
import type {
  ChatMessage,
  LlmProviderId,
  StructuredResult,
  TextRequest,
  TextResult,
} from "./types";

/** The JSON Schema sent to providers that accept one. */
export function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { target: "draft-2020-12", unrepresentable: "any" });
  delete json.$schema;
  return json;
}

/** Pulls JSON out of a reply, tolerating a ```json fence around it. */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced?.[1] ?? text).trim();
  return JSON.parse(body);
}

type Check<T> = { ok: true; data: T } | { ok: false; issues: string[] };

export function validate<T>(text: string, schema: z.ZodType<T>): Check<T> {
  let value: unknown;
  try {
    value = extractJson(text);
  } catch {
    return { ok: false, issues: ["The reply was not valid JSON."] };
  }
  const result = schema.safeParse(value);
  if (result.success) return { ok: true, data: result.data };
  return {
    ok: false,
    issues: result.error.issues
      .slice(0, 12)
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`),
  };
}

export const JSON_INSTRUCTION =
  "Reply with one JSON value that matches the schema below, and nothing else: no prose and no code fences.";

export function withSchemaInstruction(system: string | undefined, schema: z.ZodType) {
  const spec = `${JSON_INSTRUCTION}\n\nSchema:\n${JSON.stringify(jsonSchemaOf(schema))}`;
  return system ? `${system}\n\n${spec}` : spec;
}

/**
 * For providers without guaranteed schema conformance: ask once, validate with Zod, and if it
 * fails send the validation errors back for one repair. Still invalid → `SchemaError` (F04-T02).
 */
export async function generateWithRepair<T>(
  provider: LlmProviderId,
  req: TextRequest,
  schema: z.ZodType<T>,
  generate: (req: TextRequest) => Promise<TextResult>,
): Promise<StructuredResult<T>> {
  const first = await generate(req);
  const checked = validate(first.text, schema);
  if (checked.ok)
    return { data: checked.data, usage: first.usage, model: first.model, repaired: false };

  const messages: ChatMessage[] = [
    ...req.messages,
    { role: "assistant", content: first.text },
    {
      role: "user",
      content: `That reply didn't match the schema:\n- ${checked.issues.join("\n- ")}\nReply again with corrected JSON only.`,
    },
  ];
  const second = await generate({ ...req, messages });
  const usage = {
    inputTokens: first.usage.inputTokens + second.usage.inputTokens,
    outputTokens: first.usage.outputTokens + second.usage.outputTokens,
  };
  const again = validate(second.text, schema);
  if (again.ok) return { data: again.data, usage, model: second.model, repaired: true };
  throw new SchemaError(
    `The model's answer didn't match the expected shape after one repair attempt.`,
    provider,
    again.issues,
  );
}
