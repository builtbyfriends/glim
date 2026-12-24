// Glim — Native macOS Metal character playground written in raw Bun.
// Usage:
//   bun run src/main.ts
//   bun run src/main.ts --mode=states
//   bun run src/main.ts --mode=morphs
//   bun run src/main.ts --view=focus --opening=highFive
//   bun run src/main.ts --view=grid
//   bun run src/main.ts --shot=out.png --mode=adaptive --frames=90
import { MetalGlassRenderer } from "./metal/renderer";
import { openNativeWindow } from "./metal/window";
import type { CueKey } from "./sim/body";
import { PixelBudget } from "./sim/budget";
import { GlassStudio, type AdaptiveView, type AppMode } from "./ui/hud";

function arg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const hit = Bun.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

const modeArg = (arg("mode") ?? "adaptive") as AppMode;
const viewArg = (arg("view") ?? "split") as AdaptiveView;
const openingArg = (arg("opening") ?? "highFive") as CueKey | "";
const width = Number(arg("width") ?? 1240);
const height = Number(arg("height") ?? 820);
const shotPath = arg("shot");
const shotFrames = Number(arg("frames") ?? 90);
const pausedFlag = Bun.argv.includes("--paused");
const unlockFps = Bun.argv.includes("--unlock-fps");

if (shotPath) {
  const gpu = new MetalGlassRenderer();
  const studio = new GlassStudio({
    mode: modeArg,
    adaptiveView: viewArg,
    opening: openingArg,
    paused: pausedFlag,
    gpuName: "Metal",
  });
  studio.setViewport(width, height);
  studio.setFps(60);

  if (modeArg === "states" && !pausedFlag) {
    studio.replayGallery(true);
  } else if (modeArg === "morphs" && !pausedFlag) {
    studio.replayGallery(false);
  }

  let scene = studio.buildFrame(2, 1);
  const steps = pausedFlag ? 0 : Math.max(1, shotFrames);
  for (let i = 0; i < steps; i++) {
    const dt = studio.step(1 / 60);
    scene = studio.buildFrame(2, 1);
    scene.cast.draw(dt);
  }
  if (steps === 0) scene.cast.draw(0);

  gpu.render({
    width,
    height,
    scale: 2,
    glassData: scene.cast.data,
    glassCount: scene.viewSlots,
    underBoxes: scene.underBoxes,
    overBoxes: scene.overBoxes,
    segments: scene.segments,
    texts: scene.texts,
    wait: true,
  });
  await gpu.savePng(shotPath);
  console.log(`Saved ${shotPath} (${width * 2}x${height * 2} Metal, ${scene.activeAgents} characters, ${scene.viewSlots} views)`);
  gpu.dispose();
  process.exit(0);
}

let renderer: MetalGlassRenderer | undefined;
const budget = new PixelBudget();
const studio = new GlassStudio({
  mode: modeArg,
  adaptiveView: viewArg,
  opening: openingArg,
  paused: pausedFlag,
  gpuName: "Metal",
});

let lastFrameMs: number | null = null;
let fpsStamp = 0;
let fpsFrames = 0;
let needsRedraw = true;

const win = openNativeWindow(
  { title: "Glim · Bun + Metal", width, height },
  (ev) => {
    const { needsRedraw: changed, cursor } = studio.handleEvent(ev);
    win.setCursor(cursor);
    win.setAnimating(!studio.paused);
    if (changed) {
      needsRedraw = true;
      win.requestFrame();
    }
  },
  (nowMs) => {
    if (!renderer) return;
    const gap = lastFrameMs === null ? 0 : nowMs - lastFrameMs;
    if (!unlockFps && !needsRedraw && !studio.paused && gap > 0 && gap < 14) return;
    const dt = studio.step(gap / 1000);
    lastFrameMs = nowMs;
    needsRedraw = false;

    const scene = studio.buildFrame(win.scale, budget.fraction);
    const data = scene.cast.draw(dt);
    renderer.render({
      width: win.width,
      height: win.height,
      scale: win.scale,
      glassData: data,
      glassCount: scene.viewSlots,
      underBoxes: scene.underBoxes,
      overBoxes: scene.overBoxes,
      segments: scene.segments,
      texts: scene.texts,
    });

    if (!fpsStamp) {
      fpsStamp = nowMs;
      fpsFrames = 0;
    } else {
      fpsFrames++;
      if (nowMs - fpsStamp >= 1000) {
        const fps = Math.round((fpsFrames * 1000) / (nowMs - fpsStamp));
        studio.setFps(fps);
        if (!studio.paused && budget.sample(fps)) needsRedraw = true;
        fpsStamp = nowMs;
        fpsFrames = 0;
      }
    }
  },
);

studio.setViewport(win.width, win.height);
renderer = new MetalGlassRenderer(win.layer);
win.setAnimating(!studio.paused);

await win.run();
renderer.dispose();
