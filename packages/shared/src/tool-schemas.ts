import { z } from "zod";
import { TOOL_SCHEMAS, toolProgressSchema } from "./tools";

/** Every JSON Schema file the Python side reads, by file name. */
export function toolSchemaFiles(): Record<string, string> {
  const files: Record<string, string> = {
    "progress.json": JSON.stringify(z.toJSONSchema(toolProgressSchema), null, 2) + "\n",
  };
  for (const [name, { input, output }] of Object.entries(TOOL_SCHEMAS)) {
    files[`${name}.input.json`] =
      JSON.stringify(z.toJSONSchema(input, { io: "input" }), null, 2) + "\n";
    files[`${name}.output.json`] = JSON.stringify(z.toJSONSchema(output), null, 2) + "\n";
  }
  return files;
}
