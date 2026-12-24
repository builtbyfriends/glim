// Isolated macOS Apple Metal benchmark for Glim.
//
// Usage:
//   bun run bench                       (runs all cases in isolated child processes)
//   bun run scripts/bench.ts --worker=<case>
import { MetalGlassRenderer } from "../src/metal/renderer";
import { GlassStudio, type AdaptiveView } from "../src/ui/hud";

interface BenchCaseResult {
  case: string;
  device: string;
  initMs: number;
  compileMs: number;
  actors: number;
  slots: number;
  pixels: [number, number];
  frames: number;
  simP50Ms: number;
  simP95Ms: number;
  frameP50Ms: number;
  frameP95Ms: number;
  sustainedFps: number;
  rssMiB: number;
  cpuPct: number;
}

function readRssMiB(): number {
  const out = Bun.spawnSync(["ps", "-o", "rss=", "-p", String(process.pid)]).stdout.toString().trim();
  return Number(out) / 1024;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[idx]!;
}

async function runSingleCase(caseName: string): Promise<BenchCaseResult> {
  const processStart = performance.now();
  const isRetina = caseName.endsWith("-retina");
  const baseName = isRetina ? caseName.slice(0, -"-retina".length) : caseName;
  const [, viewRaw, action] = baseName.split("-") as [string, AdaptiveView, string | undefined];
  const view: AdaptiveView = viewRaw ?? "split";

  const logicalW = 1050;
  const logicalH = 820;
  const scale = isRetina ? 2 : Math.min(2, Math.sqrt(1_380_000 / (logicalW * logicalH)));

  const gpu = new MetalGlassRenderer();
  const studio = new GlassStudio({
    mode: "adaptive",
    adaptiveView: view,
    opening: view === "grid" ? "" : "highFive",
    gpuName: "Metal",
  });
  studio.setViewport(logicalW, logicalH);

  let scene = studio.buildFrame(scale, 1);
  scene.cast.draw(1 / 60);
  gpu.render({
    width: logicalW,
    height: logicalH,
    scale,
    glassData: scene.cast.data,
    glassCount: scene.viewSlots,
    underBoxes: scene.underBoxes,
    overBoxes: scene.overBoxes,
    segments: scene.segments,
    texts: scene.texts,
    wait: true,
  });
  const initMs = performance.now() - processStart;

  for (let i = 0; i < 60; i++) {
    const dt = studio.step(1 / 60);
    scene = studio.buildFrame(scale, 1);
    scene.cast.draw(dt);
    gpu.render({
      width: logicalW,
      height: logicalH,
      scale,
      glassData: scene.cast.data,
      glassCount: scene.viewSlots,
      underBoxes: scene.underBoxes,
      overBoxes: scene.overBoxes,
      segments: scene.segments,
      texts: scene.texts,
      wait: true,
    });
  }

  const simTimes: number[] = [];
  const frameTimes: number[] = [];
  const totalFrames = action === "five" ? 420 : 300;
  if (action === "five") {
    studio.applyAll = true;
  }

  const cpuStart = process.cpuUsage();
  const wallStart = performance.now();

  for (let f = 0; f < totalFrames; f++) {
    if (action === "five") {
      if (f === 0 || f === 210) studio.triggerCue("highFive");
      if (f === 62 || f === 272) studio.triggerCue("highFive");
    }
    const t0 = performance.now();
    const dt = studio.step(1 / 60);
    scene = studio.buildFrame(scale, 1);
    const data = scene.cast.draw(dt);
    const tSim = performance.now();
    gpu.render({
      width: logicalW,
      height: logicalH,
      scale,
      glassData: data,
      glassCount: scene.viewSlots,
      underBoxes: scene.underBoxes,
      overBoxes: scene.overBoxes,
      segments: scene.segments,
      texts: scene.texts,
      wait: true,
    });
    const tEnd = performance.now();
    simTimes.push(tSim - t0);
    frameTimes.push(tEnd - t0);
  }

  const wallElapsedMs = performance.now() - wallStart;
  const cpuDiff = process.cpuUsage(cpuStart);
  const cpuMs = (cpuDiff.user + cpuDiff.system) / 1000;
  const simulatedRealMs = (totalFrames / 60) * 1000;
  const cpuPctAt60Hz = (cpuMs / simulatedRealMs) * 100;

  simTimes.sort((a, b) => a - b);
  frameTimes.sort((a, b) => a - b);
  const pixelW = Math.round(logicalW * scale);
  const pixelH = Math.round(logicalH * scale);
  const rssMiB = readRssMiB();
  const res: BenchCaseResult = {
    case: caseName,
    device: gpu.deviceName,
    initMs: Number(initMs.toFixed(1)),
    compileMs: Number(gpu.compileMs.toFixed(1)),
    actors: scene.activeAgents,
    slots: scene.viewSlots,
    pixels: [pixelW, pixelH],
    frames: totalFrames,
    simP50Ms: Number(percentile(simTimes, 0.5).toFixed(2)),
    simP95Ms: Number(percentile(simTimes, 0.95).toFixed(2)),
    frameP50Ms: Number(percentile(frameTimes, 0.5).toFixed(2)),
    frameP95Ms: Number(percentile(frameTimes, 0.95).toFixed(2)),
    sustainedFps: Number((totalFrames / (wallElapsedMs / 1000)).toFixed(1)),
    rssMiB: Number(rssMiB.toFixed(1)),
    cpuPct: Number(cpuPctAt60Hz.toFixed(2)),
  };
  gpu.dispose();
  return res;
}

const workerArg = Bun.argv.find((a) => a.startsWith("--worker="));
if (workerArg) {
  const res = await runSingleCase(workerArg.slice("--worker=".length));
  console.log(JSON.stringify(res));
  process.exit(0);
}

const CASES = ["metal-grid", "metal-split", "metal-focus", "metal-split-five", "metal-split-retina"];

const results: BenchCaseResult[] = [];
for (const c of CASES) {
  const proc = Bun.spawn([process.execPath, "run", import.meta.path, `--worker=${c}`], {
    stdout: "pipe",
    stderr: "inherit",
  });
  const text = await new Response(proc.stdout).text();
  const code = await proc.exited;
  if (code !== 0) process.exit(code);
  const line = text.trim().split("\n").at(-1)!;
  results.push(JSON.parse(line) as BenchCaseResult);
}

console.log(`\n=== Glim: Raw Bun + Metal (${results[0]?.device ?? "Apple Silicon"}) ===\n`);
console.log(
  "| Case | Init (ms) | Actors / Views | Pixels | Sim p50 (ms) | Full Frame p50 / p95 (ms) | Peak FPS | CPU @ 60Hz | Total RSS (MiB) |",
);
console.log("| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: |");
for (const r of results) {
  console.log(
    `| ${r.case} | ${r.initMs.toFixed(1)} | ${r.actors} / ${r.slots} | ${r.pixels[0]}×${r.pixels[1]} | ${r.simP50Ms.toFixed(2)} | ${r.frameP50Ms.toFixed(2)} / ${r.frameP95Ms.toFixed(2)} | ${r.sustainedFps.toFixed(1)} | ${r.cpuPct.toFixed(2)}% | ${r.rssMiB.toFixed(1)} |`,
  );
}
