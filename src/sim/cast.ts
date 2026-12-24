import { body, tasks, type BodyActor, type CueKey, type TaskKey } from "./body";

// Hold one motion history per identity. A view only supplies a lens and a rectangle.
// A second view of an agent can never run its clock a second time.
export const stride = 208;

export const stills: Record<CueKey, number> = {
  ready: 1.5,
  listening: 1.69,
  thinking: 1.89,
  working: 0.54,
  waiting: 1.9,
  joy: 1.46,
  sad: 2.65,
  curious: 1.52,
  drowsy: 2.46,
  frustrated: 1.2,
  startled: 1.31,
  love: 1.14,
  highFive: 1.02,
  pearl: 9.32,
};

export interface AgentConfig {
  id: number;
  task?: TaskKey;
  phase?: number;
  colors?: readonly [string, string];
}

export interface ViewSpec {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  diameter?: number;
  offsetX?: number;
  offsetY?: number;
  zoom?: number;
  smooth?: boolean;
}

export type PointerAction = "look" | "grab" | "move" | "release" | "tap";

interface Member {
  id: number;
  task: TaskKey;
  phase: number;
  color: number[];
  actor: BodyActor | null;
  slot: number;
}

interface ZoomState {
  id: number;
  diameter: number;
  origin: number;
  target: number;
  value: number;
  t: number;
}

const linear = (x: number): number => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);

function pigment(a: string, b: string): number[] {
  const colors: number[] = [];
  for (const hex of [a, b]) {
    if (!/^#[\da-f]{6}$/i.test(hex)) throw new Error("Expected a six-digit hex color");
    for (let p = 1; p < 7; p += 2) colors.push(linear(Number.parseInt(hex.slice(p, p + 2), 16) / 255));
  }
  return colors;
}

const keys = ["center", "eyes", "face", "lids", "dye", "light", "mouth", "stage"] as const;

export class Cast {
  readonly capacity: number;
  readonly data: Float32Array;
  readonly members = new Map<number, Member>();
  active = new Set<Member>();
  slots: Member[] = [];
  face = 1;
  zoom: ZoomState[] = [];

  constructor(config: readonly AgentConfig[], capacity: number) {
    this.capacity = capacity;
    this.data = new Float32Array(stride * capacity);
    for (const { id, task = "ready", phase = 0, colors = ["#407dff", "#17d9ff"] } of config) {
      if (this.members.has(id) || !tasks.has(task) || !Number.isFinite(phase) || phase < 0) {
        throw new Error("Invalid agent configuration");
      }
      this.members.set(id, { id, task, phase, color: pigment(colors[0], colors[1]), actor: null, slot: -1 });
    }
  }

  get(id: number): BodyActor {
    const entry = this.members.get(id);
    if (!entry) throw new Error(`Unknown agent ${id}`);
    return (entry.actor ??= body(entry.task, entry.phase));
  }

  tint(id: number, colors: readonly [string, string]): void {
    const entry = this.members.get(id);
    if (!entry) throw new Error(`Unknown agent ${id}`);
    entry.color = pigment(colors[0], colors[1]);
  }

  cue(id: number, key: CueKey, still = false): void {
    if (!Object.hasOwn(stills, key)) throw new Error(`Unknown cue ${key}`);
    const a = this.get(id);
    const meeting = a.inviting && key === "highFive";
    a.cue(key);
    if (still) a.advance(meeting ? 0.32 : stills[key]);
  }

  act(id: number, kind: PointerAction, x = 0, y = 0, still = false): void {
    const a = this.get(id);
    if (kind === "look" && !still && a.gesture !== "pearl") a.aim(x, y);
    if (kind === "grab" && !still) a.grabAt(x, y);
    if (kind === "move" && !still) a.moveTo(x, y);
    if (kind === "release") {
      a.release();
      a.aim(0, 0, false);
    }
    if (kind === "tap") {
      const meet = a.inviting;
      a.tap(x, y);
      if (still) a.advance(meet ? 0.31 : 0.17);
    }
  }

  layout(views: readonly ViewSpec[], width: number, height: number): void {
    if (views.length > this.capacity) throw new Error("More views than allocated");
    const active = new Set<Member>();
    this.slots = [];
    const d = this.data;
    const from = this.zoom;
    this.zoom = [];
    for (const {
      id,
      x,
      y,
      w,
      h,
      diameter = Math.min(w, h),
      offsetX = 0,
      offsetY = 0,
      zoom = 1,
      smooth = false,
    } of views) {
      if (w <= 0 || h <= 0 || diameter <= 0 || x >= width || y >= height || x + w <= 0 || y + h <= 0) continue;
      const i = this.slots.length;
      const j = stride * i;
      const old = from[i];
      const target = Math.max(0.001, Math.min(1, zoom));
      const origin = smooth && old && old.id === id ? old.value : target;
      this.zoom.push({ id, diameter, origin, target, value: origin, t: 0 });
      const entry = this.members.get(id);
      if (!entry) throw new Error(`Unknown agent ${id}`);
      this.get(id);
      d.set([(2 * x + w) / width - 1, 1 - (2 * y + h) / height, w / width, h / height], j);
      d[j + 7] = diameter * origin;
      d.set([offsetX, offsetY, h / diameter, w / h], j + 44);
      if (!active.has(entry)) entry.slot = j;
      active.add(entry);
      this.slots.push(entry);
    }
    for (const old of this.active) if (!active.has(old)) this.act(old.id, "release");
    this.active = active;
  }

  draw(dt: number): Float32Array {
    const d = this.data;
    for (const { slot: j, actor, color: c } of this.active) {
      const a = actor!;
      if (dt > 0) a.advance(dt);
      d[j + 4] = c[0]!;
      d[j + 5] = c[1]!;
      d[j + 6] = c[2]!;
      d[j + 8] = c[3]!;
      d[j + 9] = c[4]!;
      d[j + 10] = c[5]!;
      d[j + 11] = this.face;
      for (let k = 0; k < keys.length; k++) d.set(a[keys[k]!], j + 12 + k * 4);
      d.set(a.rig, j + 48);
      d.set(a.shape, j + 128);
    }
    for (let i = 0; i < this.slots.length; i++) {
      const j = i * stride;
      const p = this.slots[i]!.slot;
      if (j !== p) {
        d.copyWithin(j + 4, p + 4, p + 7);
        d.copyWithin(j + 8, p + 8, p + 44);
        d.copyWithin(j + 48, p + 48, p + stride);
      }
      const z = this.zoom[i]!;
      if (z.value !== z.target) {
        z.t = dt === 0 ? 1 : Math.min(1, z.t + dt / 0.32);
        const f = z.t * z.t * (3 - 2 * z.t);
        z.value = z.t === 1 ? z.target : z.origin + (z.target - z.origin) * f;
        d[j + 7] = z.diameter * z.value;
      }
      d[j + 43] = z.value;
    }
    return d;
  }
}
