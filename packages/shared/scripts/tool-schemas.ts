// Writes the tools contract as JSON Schema for the Python side (ARCHITECTURE.md section 8.2).
import { mkdirSync, writeFileSync } from "node:fs";
import { toolSchemaFiles } from "../src/tool-schemas";

const dir = new URL("../../../services/pipeline-py/schemas/", import.meta.url);
const files = toolSchemaFiles();
mkdirSync(dir, { recursive: true });
for (const [name, text] of Object.entries(files)) writeFileSync(new URL(name, dir), text);
process.stdout.write(
  `Wrote ${Object.keys(files).length} schemas to services/pipeline-py/schemas.\n`,
);
