// Compiles Glim into a standalone AOT native macOS executable (dist/glim).
// Usage: bun run build
import { mkdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const OUT_DIR = join(ROOT, "dist");
const OUTFILE = join(OUT_DIR, "glim");
mkdirSync(OUT_DIR, { recursive: true });

const t0 = performance.now();
const result = await Bun.build({
  entrypoints: [join(ROOT, "src/main.ts")],
  target: "bun",
  tsconfig: join(ROOT, "tsconfig.json"),
  throw: false,
  compile: {
    aot: true,
    outfile: OUTFILE,
    trim: {
      remove: [
        "interpreter",
        "inspector",
        "profiler",
        "node-vm",
        "shell",
        "serve",
        "http2",
        "http3",
        "s3",
        "redis",
        "sql",
        "image",
        "archive",
        "html-rewriter",
        "password",
        "web-crypto",
        "brotli",
        "webview",
        "webassembly",
        "udp",
        "temporal",
        "source-maps",
      ],
    },
    disallowCodeGenerationFromStrings: "strict",
    functionSource: false,
    autoloadDotenv: false,
    autoloadBunfig: false,
  },
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

const bytes = statSync(OUTFILE).size;
console.log(`Built AOT native binary: ${OUTFILE}`);
console.log(`Size: ${(bytes / (1024 * 1024)).toFixed(2)} MiB  |  Build time: ${((performance.now() - t0) / 1000).toFixed(2)}s`);
