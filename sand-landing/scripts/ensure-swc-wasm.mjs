// Some Windows machines block Next.js's native compiler (an Application Control / Smart App Control
// policy refuses the unsigned .node file). Next then falls back to the WebAssembly compiler, but
// looks for it in node_modules/next/wasm/. This copies the npm-installed @next/swc-wasm-nodejs there.
// On machines where the native compiler loads, this is harmless and unused.
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
try {
  const src = path.dirname(require.resolve("@next/swc-wasm-nodejs/package.json"));
  const nextDir = path.dirname(require.resolve("next/package.json"));
  const dest = path.join(nextDir, "wasm", "@next", "swc-wasm-nodejs");
  if (!existsSync(path.join(dest, "wasm_bg.wasm"))) {
    mkdirSync(dest, { recursive: true });
    cpSync(src, dest, { recursive: true });
    console.log("[ensure-swc-wasm] copied the WebAssembly compiler for Next.js");
  }
} catch (err) {
  console.warn("[ensure-swc-wasm] skipped:", err instanceof Error ? err.message : err);
}
