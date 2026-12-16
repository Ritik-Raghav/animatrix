// Bundles the worker and its workspace packages into one ESM file for production.
import { build } from "esbuild";

await build({
  entryPoints: ["src/index.ts"],
  outfile: "dist/index.js",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  sourcemap: true,
  minifySyntax: true,
  legalComments: "none",
  // Optional native bindings that the pure-JS packages fall back from.
  external: ["pg-native", "pino-pretty", "@animatrix/renderer", "@remotion/*", "remotion"],
  // Lets bundled CommonJS dependencies `require()` Node built-ins from an ESM bundle.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  logLevel: "info",
});
