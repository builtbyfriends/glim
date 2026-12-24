import { describe, expect, test } from "bun:test";
import { MetalGlassRenderer } from "../src/metal/renderer";
import { body, type BodyActor, type CueKey, type TaskKey } from "../src/sim/body";
import { PixelBudget } from "../src/sim/budget";
import { Cast, stride } from "../src/sim/cast";
import { activities, cues } from "../src/sim/reactions";
import { GlassStudio } from "../src/ui/hud";

const TASKS: readonly TaskKey[] = ["ready", "listening", "thinking", "working", "waiting"];
const ALL_CUES: readonly CueKey[] = [
  ...TASKS,
  "joy",
  "frustrated",
  "highFive",
  "love",
  "startled",
  "sad",
  "drowsy",
  "curious",
  "pearl",
];
const FIELDS = ["rig", "shape", "center", "eyes", "lids", "mouth", "stage", "face", "dye", "light"] as const;

function driveActor(actor: BodyActor, frame: number, action: string): void {
  if (frame === 0 && ALL_CUES.includes(action as CueKey)) actor.cue(action as CueKey);
  if (action === "drag") {
    if (frame === 0) actor.grabAt(0.6, -0.7);
    if (frame < 270) actor.moveTo(Math.sin(frame * 0.07), Math.cos(frame * 0.07));
    if (frame === 270) actor.release();
  }
  if (action === "interrupt") {
    if (frame % 40 === 0) {
      const next = ALL_CUES[frame / 40 + 1];
      if (next) actor.cue(next);
    }
    if (frame % 57 === 9) actor.tap(0.7, -0.3);
  }
}

describe("Glim simulation determinism", () => {
  test("identical poses at 30, 60, and 120 Hz across all five starting tasks", () => {
    for (const [i, task] of TASKS.entries()) {
      const rates = [30, 60, 120] as const;
      const actors = rates.map(() => body(task, i * 2.143));
      for (let frame = 0; frame < 900; frame += 2) {
        for (const [index, actor] of actors.entries()) {
          if (frame < 360) driveActor(actor, frame, "interrupt");
          if (frame === 360) actor.cue("pearl");
          if (frame >= 440 && frame <= 710) driveActor(actor, frame - 440, "drag");
          for (let j = 0; j < rates[index]! / 30; j++) actor.advance(1 / rates[index]!);
          for (const field of FIELDS) {
            expect(actor[field].every(Number.isFinite)).toBe(true);
            if (index > 0) expect(actor[field]).toEqual(actors[0]![field]);
          }
        }
      }
    }
  });

  test("930 synchronized frames match five projections and sleep/resume invisible characters", () => {
    const specs = Array.from({ length: 100 }, (_, i) => ({
      id: i,
      phase: i * 0.141,
      task: (["ready", "listening", "thinking", "working"] as const)[i % 4]!,
    }));
    const views = specs.map(({ id }) => ({ id, x: (id % 10) * 30, y: Math.floor(id / 10) * 30, w: 24, h: 24 }));
    const scene = new Cast(specs, 104);
    const one = new Cast(specs, 1);
    const hero = { id: 41, x: 0, y: 0, w: 600, h: 600, smooth: true, zoom: 1 };
    const thumbs = [24, 48, 96].map((size, i) => ({ id: 41, x: 610 + 100 * i, y: 160, w: size, h: size }));
    one.layout([hero], 960, 640);
    const actor = one.get(41);
    const base = scene.get(41);

    const match = (d: Float32Array, a: number, b: number) => {
      for (const [lo, hi] of [
        [4, 7],
        [8, 43],
        [48, 208],
      ] as const) {
        for (let i = lo; i < hi; i++) expect(d[a * stride + i]).toBe(d[b * stride + i]);
      }
    };

    for (let f = 0; f < 930; f++) {
      if (f % 30 === 0) {
        hero.zoom = [1, 0.04, 0.08, 0.16][(f / 30) % 4]!;
        scene.layout([hero, ...views, ...thumbs], 960, 640);
      }
      for (const group of [scene, one]) {
        if (f === 0) group.cue(41, "pearl");
        if (f === 275) group.tint(41, ["#9351ff", "#ff76f4"]);
        if (f === 760) group.cue(41, "highFive");
        if (f === 831) group.act(41, "tap");
        if (f === 891) group.act(41, "grab", 0.32, 0.25);
        if (f === 908) group.act(41, "release");
      }
      const d = scene.draw(1 / 60);
      const ref = one.draw(1 / 60);
      expect(scene.get(41)).toBe(base);
      expect(base.time).toBe(actor.time);
      expect(d.length).toBe(104 * stride);
      for (const slot of [42, 101, 102, 103]) match(d, 0, slot);
      for (let k = 12; k < 208; k++) {
        if (k < 43 || k > 47) expect(d[k]).toBe(ref[k]);
      }
      if (f === 735) expect(base.task).toBe("listening");
      if (f === 831) expect(base.inviting).toBe(false);
    }

    const frozen = scene.get(22).time;
    scene.layout([hero, { id: 22, x: 1000, y: 0, w: 16, h: 16 }], 960, 640);
    expect(scene.active.size).toBe(1);
    scene.draw(0.2);
    expect(scene.get(22).time).toBe(frozen);
    scene.layout(views, 960, 640);
    scene.draw(1 / 60);
    expect(scene.get(22).time).toBeGreaterThan(frozen);
    expect(scene.active.size).toBe(100);
  });

  test("all 40 reaction-to-activity returns and 25 activity overrides", () => {
    const names: TaskKey[] = ["ready", ...activities.map(([, key]) => key)];
    const cast = new Cast(
      names.map((task, id) => ({ id, task, phase: id * 0.39 })),
      names.length,
    );
    const views = names.map((_, id) => ({ id, x: id * 64, y: 0, w: 64, h: 64 }));
    cast.layout(views, 320, 64);
    const run = (seconds: number) => {
      for (let f = 0; f < seconds * 60; f++) cast.draw(1 / 60);
    };
    const ids = views.map((v) => v.id);
    run(2);
    for (const [, key] of cues) {
      for (const id of ids) cast.cue(id, key);
      run(1);
      for (const id of ids) expect(cast.get(id).gesture).toBe(key);
      if (key === "highFive") for (const id of ids) cast.cue(id, key);
      run(5.6);
      for (const id of ids) {
        const actor = cast.get(id);
        expect(actor.task).toBe(names[id]!);
        expect(actor.gesture).toBe("");
        expect(actor.rig.every(Number.isFinite)).toBe(true);
      }
    }
    for (const key of names) {
      for (const id of ids) cast.cue(id, "joy");
      run(0.2);
      for (const id of ids) cast.cue(id, key);
      run(0.8);
      for (const id of ids) {
        expect(cast.get(id).gesture).toBe("");
        expect(cast.get(id).task).toBe(key);
      }
    }
  });

  test("PixelBudget holds through isolated misses, steps down under load, and recovers", () => {
    const budget = new PixelBudget();
    for (const f of [60, 30, 60, 58, 29, 57, 55]) expect(budget.sample(f)).toBe(false);
    expect(budget.fraction).toBe(1);
    for (let i = 0; i < 12; i++) budget.sample(31);
    expect(budget.fraction).toBe(0.67);
    for (let i = 0; i < 28; i++) budget.sample(60);
    expect(budget.fraction).toBe(1);
  });
});

describe("Native Metal rendering & HUD", () => {
  test("compiles character-only MSL shaders and renders Adaptive (104 views), States (4), and Morphs (8)", () => {
    const gpu = new MetalGlassRenderer();
    try {
      expect(gpu.deviceName.length).toBeGreaterThan(0);

      const cases: Array<{ mode: "adaptive" | "states" | "morphs"; view?: "split" | "focus" | "grid"; expectSlots: number }> = [
        { mode: "adaptive", view: "split", expectSlots: 104 },
        { mode: "adaptive", view: "focus", expectSlots: 1 },
        { mode: "adaptive", view: "grid", expectSlots: 100 },
        { mode: "states", expectSlots: 4 },
        { mode: "morphs", expectSlots: 8 },
      ];

      for (const c of cases) {
        const studio = new GlassStudio({ mode: c.mode, adaptiveView: c.view ?? "split", opening: "highFive" });
        studio.setViewport(1050, 820);
        if (c.mode !== "adaptive") studio.replayGallery(c.mode === "states");
        let scene = studio.buildFrame(1, 1);
        for (let f = 0; f < 40; f++) {
          const dt = studio.step(1 / 60);
          scene = studio.buildFrame(1, 1);
          scene.cast.draw(dt);
        }
        expect(scene.viewSlots).toBe(c.expectSlots);
        const ok = gpu.render({
          width: 1050,
          height: 820,
          scale: 1,
          glassData: scene.cast.data,
          glassCount: scene.viewSlots,
          underBoxes: scene.underBoxes,
          overBoxes: scene.overBoxes,
          segments: scene.segments,
          texts: scene.texts,
          wait: true,
        });
        expect(ok).toBe(true);
        const px = gpu.readPixels();
        let litPixels = 0;
        for (let i = 0; i < px.bgra.length; i += 4) {
          if (px.bgra[i]! + px.bgra[i + 1]! + px.bgra[i + 2]! > 80) litPixels++;
        }
        expect(litPixels).toBeGreaterThan(2000);
      }

      // Verify High Five tap interaction meets the palm
      const studio = new GlassStudio({ mode: "adaptive", adaptiveView: "focus", opening: "highFive" });
      studio.setViewport(1050, 820);
      studio.buildFrame(1, 1);
      for (let f = 0; f < 60; f++) {
        studio.step(1 / 60);
        studio.adaptiveCast.draw(1 / 60);
      }
      expect(studio.adaptiveCast.get(0).inviting).toBe(true);
      studio.handleEvent({ type: "down", x: 525, y: 410, clicks: 1 });
      studio.handleEvent({ type: "up", x: 525, y: 410 });
      expect(studio.adaptiveCast.get(0).inviting).toBe(false);
    } finally {
      gpu.dispose();
    }
  });
});
