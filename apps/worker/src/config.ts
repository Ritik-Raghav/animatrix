import { join } from "node:path";
import { managedPython } from "@animatrix/tts/runtime";
import {
  dataDir,
  findRepoRoot,
  loadRootEnvFile,
  parseEnv,
  workerEnvSchema,
  type WorkerEnv,
} from "@animatrix/shared/env";

export function loadConfig(): WorkerEnv {
  if (process.env.NODE_ENV !== "production") loadRootEnvFile(import.meta.dirname);
  return parseEnv(workerEnvSchema, process.env);
}

/** Where the Python audio tools and the shared file storage are (M4a). */
export function pipelineConfig(env: WorkerEnv) {
  const data = dataDir(env);
  return {
    /** The creator's PIPELINE_PYTHON, else the local voice Animatrix installed, else python3. */
    get python() {
      return env.PIPELINE_PYTHON !== "python3"
        ? env.PIPELINE_PYTHON
        : (managedPython(data) ?? env.PIPELINE_PYTHON);
    },
    ...(env.ANIMATRIX_VOICE2 ? { voice2: true } : {}),
    dir:
      env.PIPELINE_DIR ||
      join(findRepoRoot(import.meta.dirname) ?? process.cwd(), "services/pipeline-py"),
    dataDir: data,
  };
}
