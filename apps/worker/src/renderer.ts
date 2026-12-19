import type * as Renderer from "@animatrix/renderer";

/*
 * The renderer (Remotion and the scene kit) runs on the host worker only. It loads on first use,
 * so a worker without it (the Docker worker, which leaves it out of its bundle) still starts and
 * serves the other queues; a render job there fails with a clear message instead.
 */
type R = typeof Renderer;
let mod: R | null = null;
let loading: Promise<R> | null = null;

function load(): Promise<R> {
  if (mod) return Promise.resolve(mod);
  loading ??= import("@animatrix/renderer").then(
    (m) => (mod = m),
    (err: unknown) => {
      loading = null;
      throw new Error(
        "The renderer isn't installed with this worker. Animation, sound and renders run on the host worker.",
        { cause: err },
      );
    },
  );
  return loading;
}

type Fn = (...args: unknown[]) => unknown;
/** An async renderer function, loading the renderer on the first call. */
const lazy = <K extends keyof R>(name: K) =>
  (async (...args: unknown[]) => ((await load())[name] as Fn)(...args)) as R[K];
/** A sync helper, only called on what an async renderer function just returned. */
const loaded = <K extends keyof R>(name: K) =>
  ((...args: unknown[]) => {
    if (!mod) throw new Error("The renderer isn't loaded yet.");
    return (mod[name] as Fn)(...args);
  }) as R[K];

export const audit = lazy("audit");
export const bundleWorkspace = lazy("bundleWorkspace");
export const prepareWorkspace = lazy("prepareWorkspace");
export const preview = lazy("preview");
export const typecheck = lazy("typecheck");
export const silentWav = lazy("silentWav");
export const renderMaster = lazy("renderMaster");
export const mixdown = lazy("mixdown");
export const pipelineTool = lazy("pipelineTool");
export const prepareSound = lazy("prepareSound");
export const readSound = lazy("readSound");
export const auditReport = loaded("auditReport");
export const mixSummary = loaded("mixSummary");
export type { LibrarySound, MixResult, WorkspaceInput } from "@animatrix/renderer";
