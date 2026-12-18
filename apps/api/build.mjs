// Bundles the API and its workspace packages into one ESM file for production.
import { cp } from "node:fs/promises";
import { build } from "esbuild";

await build({
  entryPoints: ["src/server.ts"],
  outfile: "dist/server.js",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  sourcemap: true,
  minifySyntax: true,
  legalComments: "none",
  // Optional native bindings that the pure-JS packages fall back from.
  external: ["pg-native", "pino-pretty", "dictionary-en", "dictionary-en-gb"],
  // Lets bundled CommonJS dependencies `require()` Node built-ins from an ESM bundle.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  logLevel: "info",
});
await cp("src/modules/projects/kit.py", "dist/kit.py");
// Each dictionary reads its Hunspell files relative to its module at runtime.
for (const name of ["dictionary-en", "dictionary-en-gb"])
  await cp(
    new URL(".", import.meta.resolve(name)),
    new URL("./dist/node_modules/" + name + "/", import.meta.url),
    { recursive: true },
  );
