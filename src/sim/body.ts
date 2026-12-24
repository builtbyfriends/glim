import { duration, score } from "./acting";
import { expression } from "./expression";
import { length as pearlLength } from "./performance";

const { sin, cos, abs, sqrt, hypot, min, max, exp } = Math;
const clamp = (v: number, a = 0, b = 1): number => min(b, max(a, v));
const ease = (x: number): number => {
  const u = clamp(x);
  return u * u * (3 - 2 * u);
};
const hump = (x: number, c: number, w: number): number => exp(-(((x - c) / w) ** 2));
const mix = (a: number, b: number, x: number): number => a + (b - a) * x;

// Sample the acting score once per tick, independent of the view's size.
// Advance the springs twice on a linear ramp between consecutive samples.
// This keeps the fast lid and gaze modes from alternating around the target.
const step = 1 / 60;
const half = step / 2;
const parts = 19;
export const nodeCount = parts + 1;

export type TaskKey = "ready" | "listening" | "thinking" | "working" | "waiting";
export type ReactionKey = "joy" | "sad" | "frustrated" | "curious" | "startled" | "drowsy" | "love" | "highFive" | "pearl";
export type CueKey = TaskKey | ReactionKey;

export const tasks = new Set<TaskKey>(["ready", "listening", "thinking", "working", "waiting"]);
const moods = ["flow", "curious", "flow", "drowsy", "flow", "startled", "curious", "flow", "drowsy"] as const;
const lengths: Record<ReactionKey, number> = {
  love: 3.12,
  pearl: pearlLength,
  highFive: 4.84,
  curious: 5.96,
  startled: 5.96,
  drowsy: 5.96,
  joy: 4.35,
  sad: 5.56,
  frustrated: 4.63,
};

class Spring {
  v: number;
  speed = 0;
  last: number;

  constructor(initial = 0) {
    this.v = initial;
    this.last = initial;
  }

  to(goal: number, w: number, z = 0.85, immediate = false): number {
    const pull = half * w * w;
    const drag = 1 - 2 * z * w * half;
    const mid = immediate ? goal : (this.last + goal) * 0.5;
    this.last = goal;
    const speed = drag * this.speed + pull * (mid - this.v);
    this.v += half * speed;
    this.speed = drag * speed + pull * (goal - this.v);
    return (this.v += half * this.speed);
  }
}

// A position, shape and rate of change persist for each region. Interrupting
// an action changes targets only. Small unused nodes sink into the mass.
class Node {
  readonly at = new Float64Array(7);
  readonly speed = new Float64Array(7);
  readonly last = new Float64Array(7);

  move(target: Float64Array, j: number, rate: number, initial: boolean): void {
    for (let k = 0; k < 7; k++) {
      const w = k >= 2 ? rate * 1.13 : rate;
      const goal = target[j + k]!;
      if (initial) this.at[k] = this.last[k] = goal;
      const pull = half * w * w;
      const drag = 1 - 1.82 * w * half;
      const v = drag * this.speed[k]! + pull * ((this.last[k]! + goal) * 0.5 - this.at[k]!);
      this.last[k] = goal;
      const x = this.at[k]! + half * v;
      this.speed[k] = drag * v + pull * (goal - x);
      this.at[k] = x + half * this.speed[k]!;
    }
  }
}

export interface BodyActor {
  voice(levels: Float32Array | number[] | null): void;
  readonly rig: Float32Array;
  readonly shape: Float32Array;
  readonly center: Float32Array;
  readonly eyes: Float32Array;
  readonly lids: Float32Array;
  readonly mouth: Float32Array;
  readonly stage: Float32Array;
  readonly face: Float32Array;
  readonly dye: Float32Array;
  readonly light: Float32Array;
  advance(dt: number): BodyActor;
  cue(key: CueKey): void;
  aim(x: number, y: number, active?: boolean): void;
  grabAt(x: number, y: number): void;
  moveTo(x: number, y: number): void;
  release(): void;
  tap(x?: number, y?: number): void;
  readonly time: number;
  readonly playhead: number;
  readonly gesture: ReactionKey | "";
  readonly task: TaskKey;
  readonly inviting: boolean;
}

export function body(start: TaskKey = "ready", offset = 0): BodyActor {
  const nodes = Array.from({ length: parts }, () => new Node());
  const caps = Array.from({ length: 5 }, () => new Spring());
  const rig = new Float32Array(nodeCount * 4);
  const shape = new Float32Array(nodeCount * 4);
  const four = () => new Float32Array(4);
  const center = four();
  const eyes = four();
  const lids = four();
  const mouth = four();
  const mouthTarget = four();
  const stage = four();
  const face = four();
  const dye = four();
  const light = four();
  const gaze = Array.from({ length: 18 }, () => new Spring());
  const pressure = new Spring();
  const targetX = new Spring();
  const targetY = new Spring();
  const attention = new Spring();
  const turnToSpeaker = new Spring(0.78);
  const handX = new Spring();
  const handY = new Spring();
  const approach = new Spring();
  const bulk = new Spring(1);
  const script = score();
  const p = script.values;
  const features = script.gaze;

  // Preserve a clean pose before contact, so an interruption never
  // applies the same tug twice. The heel is last to change course.
  const previous = new Float64Array(p.length);
  const from = new Float64Array(p.length);
  let transition = 1;
  let slow = false;
  let cut = false;
  let priorAction: string = start;

  function blend(action: string): void {
    if (action !== priorAction || cut) {
      from.set(previous);
      transition = half;
      cut = false;
      slow = !gesture && (task !== "ready" || tasks.has(priorAction as TaskKey));
      priorAction = action;
    }
    if (transition < (slow ? 0.48 : 0.36)) {
      const settle = ease(transition / (slow ? 0.369 : 0.238));
      const follow = ease(transition / (slow ? 0.462 : 0.338));
      for (let i = 0; i < parts; i++) {
        const j = i * 7;
        if (i === 11 || i === 12 || i === 18) continue;
        const old = from[j + 4]! > 0.003;
        const next = p[j + 4]! > 0.003;
        if (!old && !next) continue;
        const foot = i === 2 || i === 3 || i === 10 || i === 17;
        const loose = i === 13 || i === 15;
        const amount = foot && action !== "listening" ? follow : settle;
        const size = loose && !next && !slow ? ease((transition - 0.123) / 0.186) : amount;
        const x = old ? from[j]! : from[0]!;
        const y = old ? from[j + 1]! : from[1]!;
        p[j] = mix(x, next ? p[j]! : p[0]!, amount);
        p[j + 1] = mix(y, next ? p[j + 1]! : p[1]!, amount);
        for (let k = 2; k < 7; k++) p[j + k] = mix(from[j + k]!, p[j + k]!, size);
      }
      transition += step;
    }
    previous.set(p);
  }

  const lead = 22 * step;
  let initial = true;
  let task: TaskKey = start;
  let gesture: ReactionKey | "" = "";
  let t = offset + lead;
  let age = t;
  let gtime = 0;
  let frame = Math.floor(offset * 60) + 22;
  let accumulator = 0;
  let met = -1;
  let ux = 0;
  let uy = 0;
  let watch = false;
  let since = 9;
  let gripX = 0;
  let gripY = 0;
  let grab = false;
  let poke = 9;
  let pearlLight = 0;
  let beadTime = offset % duration;
  let pass = 0;
  let pokeX = 0;
  let pokeY = 0;
  let letGo = 9;
  let releaseX = 0;
  let releaseY = 0;

  if (task === "ready") {
    beadTime +=
      0.904 * lead +
      (0.119 / 0.751) * (cos(0.751 * offset) - cos(0.751 * t)) +
      (0.111 / 0.34) * (sin(0.34 * t) - sin(0.34 * offset));
  }

  let voice: Float32Array | number[] | null = null;

  const id: BodyActor = {
    voice(levels) {
      voice = levels;
    },
    rig,
    shape,
    center,
    eyes,
    lids,
    mouth,
    stage,
    face,
    dye,
    light,
    advance,
    cue,
    aim,
    grabAt,
    moveTo,
    release,
    tap,
    get time() {
      return t;
    },
    get playhead() {
      return gesture ? gtime : age;
    },
    get gesture() {
      return gesture;
    },
    get task() {
      return task;
    },
    get inviting() {
      return gesture === "highFive" && met < 0 && gtime < 3.51;
    },
  };

  function cue(key: CueKey): void {
    if (Object.hasOwn(lengths, key)) {
      if (key === "highFive" && id.inviting) {
        tap();
        return;
      }
      cut = true;
      gesture = key as ReactionKey;
      gtime = 0;
      met = -1;
    } else if (tasks.has(key as TaskKey)) {
      if (task !== key) {
        task = key as TaskKey;
        age = 0;
      }
      if (key === "ready" && priorAction !== "ready" && beadTime > 1.3 && beadTime < 4.5) beadTime = 0.25;
      gesture = "";
      gtime = 0;
      met = -1;
    }
  }

  function aim(x: number, y: number, active = true): void {
    watch = active;
    since = 0;
    if (active) {
      ux = clamp(x * 1.48, -1, 1);
      uy = clamp(y * 1.48, -1, 1);
    }
  }

  function grabAt(x: number, y: number): void {
    grab = true;
    moveTo(x, y);
  }

  function moveTo(x: number, y: number): void {
    const limit = 0.84 / max(0.84, hypot(x, y));
    gripX = x * limit;
    gripY = y * limit;
    aim(x, y);
  }

  function release(): void {
    if (grab) {
      letGo = 0;
      releaseX = handX.v;
      releaseY = handY.v;
    }
    grab = false;
  }

  function tap(x = 0, y = 0): void {
    if (id.inviting) {
      met = max(gtime, 0.556);
      return;
    }
    poke = 0;
    pokeX = clamp(x, -0.82, 0.82);
    pokeY = clamp(y, -0.82, 0.82);
  }

  function advance(dt: number): BodyActor {
    if (!Number.isFinite(dt) || dt <= 0) return id;
    accumulator += dt;
    while (accumulator >= step - 1e-9) {
      tick();
      accumulator -= step;
    }
    return id;
  }

  function tick(): void {
    t += step;
    frame++;
    if (!gesture) age += step;
    gtime += step;
    since += step;
    poke += step;
    letGo += step;
    const deadline = gesture === "highFive" && met >= 0 ? met + 1.372 : gesture ? lengths[gesture] : 0;
    if (gesture && gtime >= deadline) {
      gesture = "";
      met = -1;
      if (task === "ready" && beadTime > 1.3 && beadTime < 4.5) beadTime = 5.82;
    }
    const action = gesture || task;
    const listening = action === "listening";
    const focus = listening ? 1 : 1 - ease((since - 1.85) / 1.12);
    const seen = attention.to(+watch * focus, 15, 0.93, true);
    const tx = targetX.to(ux * seen, 18, 0.92);
    const ty = targetY.to(uy * seen, 17, 0.92);
    const lean = turnToSpeaker.to(0.78 * (1 - seen) + tx, 8.3, 1, true);
    if (!gesture && task === "ready") {
      beadTime += step * (0.904 + 0.119 * sin(0.751 * t) + 0.111 * cos(t * 0.34));
      if (beadTime >= duration) {
        beadTime -= duration;
        pass++;
      }
    }
    script.prepare(
      action,
      t,
      gesture ? gtime : age,
      beadTime,
      moods[pass % moods.length]!,
      pass % 2 ? 1 : -1,
      lean,
      met,
      voice,
    );

    const baseHeadX = p[0]!;
    const baseHeadY = p[1]!;
    const switched = action !== priorAction || cut;
    blend(action);
    const pressed = clamp(pressure.to(+grab, 23, 0.91, true));
    const grip = 1 / max(0.94, bulk.v);
    const gx = handX.to(gripX * grip, 33, 0.9, true);
    const gy = handY.to(gripY * grip, 33, 0.9, true);
    const dist = hypot(gx, gy);
    const reach = pressed * ease(dist / 0.46);
    const sx = mix(p[0]!, gx, reach);
    const sy = mix(p[1]!, gy, reach);
    const beadRadius = (0.146 + 0.014 * sin(t * 3.2)) * reach;
    script.lens(11, sx, sy, beadRadius, beadRadius, beadRadius);
    script.lens(12, mix(p[0]!, sx, 0.727), mix(p[1]!, sy, 0.727), 0.157 * reach, 0.165 * reach, 0.162 * reach);
    script.lens(18, mix(p[0]!, sx, 0.47), mix(p[1]!, sy, 0.47), 0.172 * reach, 0.17 * reach, 0.174 * reach);

    const cueTurn = gesture ? 0.24 : action === "ready" ? 1 : listening ? 0.225 : 0.48;
    const kick = hump(poke, 0.083, 0.073);
    const spill = hump(poke, 0.318, 0.149);
    const returning = hump(letGo, 0.212, 0.192);
    const followX = 0.136 * tx * cueTurn;
    const followY = 0.089 * ty * cueTurn;
    const eyeBias = (listening ? 0.94 : cueTurn) * seen;
    const a = features;
    a[0] = a[0]! + 0.052 * tx * cueTurn + 0.024 * pressed * gx;
    a[1] = a[1]! + 0.047 * ty * cueTurn + 0.024 * pressed * gy;
    a[2] = a[2]! - (0.203 * cueTurn * tx + 0.14 * pressed * gx + 0.151 * kick * (pokeX + 0.31));
    a[3] = max(0.05, a[3]! * (1 - 0.94 * kick)) + (0.069 * seen + 0.115 * pressed) * ease(a[3]! / 0.46);
    a[4] = max(a[4]!, 0.9 * hump(poke, 0.481, 0.213), 0.66 * returning);

    const live = 0.033 * sin(t * 1.17 + 0.5 * cos(0.95 * t));
    const float = 0.033 * cos(t * 1.45);
    const hand = action === "highFive";
    const contact = hand && met >= 0 ? gtime - met : -10;
    const tied =
      action === "working" ||
      action === "waiting" ||
      action === "love" ||
      action === "curious" ||
      action === "startled" ||
      hand;

    for (let i = 0; i < parts; i++) {
      const node = nodes[i]!;
      const j = i * 7;
      const old = node.at;
      const drag = i === 11 || i === 12 || i === 18;
      if (p[j + 4]! < 0.00001) {
        p[j] = p[0]! + (old[0]! - p[0]!) * 0.81;
        p[j + 1] = p[1]! + (old[1]! - p[1]!) * 0.81;
        p[j + 2] = p[j + 3] = p[j + 4] = 0.003;
        p[j + 5] = p[j + 6] = 0;
      } else if (!drag) {
        const head = i === 0 || i === 1;
        const foot = i === 2 || i === 3 || i === 10 || i === 17;
        const free = i === 13 || i === 15;
        const weight = listening
          ? i === 0
            ? 1
            : 0.38
          : head
            ? i === 0
              ? 1
              : 0.53
            : foot
              ? -0.19
              : free
                ? 0.03
                : 0.81;
        const fold = listening
          ? 0.159
          : tied
            ? foot
              ? 0.28
              : 0.172
            : foot
              ? 0.83
              : head
                ? 0.16
                : free
                  ? 0.075
                  : 0.48;
        const pull = reach * (free ? 0.69 : foot ? 0.36 : head ? 0.3 : 0.44);
        const dent = poke < 1 ? hump(poke, 0.044 + 0.143 * hypot(p[j]! - pokeX, p[j + 1]! - pokeY), 0.096) : 0;
        const fall =
          letGo < 1.5 ? hump(letGo, 0.102 + 0.136 * hypot(p[j]! - releaseX, p[j + 1]! - releaseY), 0.163) : 0;
        const force = 1 - 0.4 * pressed;
        const waveX = 3.45 * p[j]! + 2.27 * p[j + 1]!;
        const waveY = 2.51 * p[j + 1]! - 1.4 * p[j]!;
        const slide = 0.026 * sin(2.51 * t + waveX) + 0.013 * cos(0.82 * t + 0.6 * waveX);
        p[j] = p[j]! + followX * weight + fold * (live + slide) - dent * 0.14 * pokeX - 0.099 * fall * releaseX;
        p[j + 1] =
          p[j + 1]! +
          followY * weight +
          fold * (float + 0.025 * sin(t * 2.31 + waveY)) -
          dent * (0.061 + 0.091 * pokeY) -
          0.098 * fall * releaseY;
        p[j] = mix(p[j]!, gx, pull);
        p[j + 1] = mix(p[j + 1]!, gy, pull);
        p[j + 2] = p[j + 2]! * (1 + 0.123 * dent - 0.042 * fall + 0.025 * fold * sin(2.24 * t + waveX)) * (1 - 0.092 * reach);
        p[j + 3] = p[j + 3]! * (1 - 0.174 * dent + 0.038 * fall + fold * 0.12 * cos(1.93 * t + waveY));
        p[j + 5] = p[j + 5]! + fold * (0.183 * cos(2.3 * t - 0.67 * waveX) * force - 0.21 * spill) + 0.09 * gx * reach;
      }
      let rate = 14.4;
      if (drag) rate = 32;
      else if (hand && i >= 4 && i !== 13 && i !== 15) rate = 24 + 14 * hump(contact, 0.076, 0.19);
      else if (i === 0) rate = 21;
      else if (i === 1) rate = 14.5;
      else if (action === "working") rate = 22;
      else if (listening) rate = voice ? 34 : 16;
      else if (i === 2 || i === 3) rate = 10.3;
      else if (hand) rate = 19.6;
      else if (i === 13 || i === 15) rate = 17.8;
      node.move(p, j, rate, initial);
      if (i >= 4 && i <= 8) caps[i - 4]!.to(script.spans[i - 4]! * ease(transition / 0.226), rate, 0.916);
    }

    const core = nodes[0]!.at;
    const ex = core[0]! + gaze[0]!.to(clamp(a[0]! - baseHeadX, -0.104, 0.104), 32, 0.95);
    const ey = core[1]! + gaze[1]!.to(clamp(a[1]! - baseHeadY, -0.106, 0.106), 34, 0.93);
    const heading = gaze[2]!.to(a[2]!, 21, 0.88);
    const c = cos(heading);
    const s = sin(heading);
    const lid = gaze[3]!.to(clamp(a[3]!, 0.035, 1.33), 50, 0.83, switched);
    lids[0] = gaze[10]!.to(a[10]!, 30);
    lids[1] = gaze[11]!.to(a[11]!, 33);
    lids[2] = gaze[12]!.to(a[12]!, 29);
    lids[3] = gaze[13]!.to(a[13]! + 0.64 * kick, 32);
    const joy = clamp(gaze[4]!.to(a[4]!, 27, 0.92));
    eyes[0] = c * ex + s * ey;
    eyes[1] = -s * ex + c * ey;
    eyes[2] = lid;
    eyes[3] = joy;
    center[2] = heading;
    center[3] = 1;

    for (let i = 0; i < parts; i++) {
      const j = i * 4;
      const v = nodes[i]!.at;
      const x = v[0]!;
      const y = v[1]!;
      const w = max(0.003, v[2]!);
      const h = max(0.003, v[3]!);
      const z = max(0.003, v[4]!);
      const leanVal = v[5]!;
      const aa = (z / w) ** 2;
      const bb = (z / h) ** 2;
      const u = c - leanVal * s;
      const k = -s - leanVal * c;
      const A = aa * u * u + bb * s * s;
      const B = aa * u * k + bb * s * c;
      rig[j] = c * x + s * y;
      rig[j + 1] = -s * x + c * y;
      rig[j + 2] = A;
      rig[j + 3] = (aa * bb) / A;
      const emerge = ease((z - 0.014) / 0.053);
      shape[j] = z * z;
      shape[j + 1] = -B / A;
      shape[j + 2] = max(0.0001, v[6]! * emerge * 2.34);
      shape[j + 3] = -0.0046 * (1 - emerge);
      if (i >= 4 && i <= 8 && caps[i - 4]!.v > 0.00001) {
        const span = caps[i - 4]!.v;
        shape[j + 3] = shape[j + 3]! + span * max(0.35, u) * emerge;
        const fraction = ease(shape[j + 3]! / 0.043);
        shape[j + 1] = mix(shape[j + 1]!, -k / max(0.35, u), fraction);
        const axis = 1 + shape[j + 1]! ** 2;
        rig[j + 2] = mix(A, aa / axis, fraction);
        rig[j + 3] = mix(rig[j + 3]!, aa * axis, fraction);
      }
    }

    const j = parts * 4;
    rig[j] = eyes[0]!;
    rig[j + 1] = eyes[1]!;
    rig[j + 2] = 0.29;
    rig[j + 3] = 0.365;
    shape[j] = 0.033;
    shape[j + 1] = 0;
    shape[j + 2] = 0.076;
    shape[j + 3] = 0;

    if (initial || frame % 3 === 1) volumeTarget = clamp(Math.cbrt(0.484 / volume()), 0.87, 1.127);
    if (initial) bulk.v = bulk.last = volumeTarget;
    initial = false;

    const meet =
      contact >= 0
        ? 0.159 * hump(contact, 0.062, 0.067) -
          0.115 * hump(contact, 0.236, 0.096) +
          0.041 * hump(contact, 0.44, 0.141)
        : 0;
    const factor = bulk.to(volumeTarget, 11.2, 0.932, true) * (1 + approach.to(meet, 29, 0.903, true));
    const dx = mix(rig[52]!, rig[60]!, a[15]!) - eyes[0]!;
    const dy = mix(rig[53]!, rig[61]!, a[15]!) - eyes[1]!;
    const distance = hypot(dx, dy);
    const fix = a[14]! * ease((distance - 0.285) / 0.194) * ease(transition / 0.176);
    const norm = max(0.16, distance);
    a[6] = mix(mix(a[6]!, dx / norm, fix), c * tx + s * ty, eyeBias);
    a[7] = mix(mix(a[7]!, dy / norm, fix), c * ty - s * tx, eyeBias);
    expression(action, gesture ? gtime : age, met, t, a, mouthTarget);
    mouthTarget[0] = mix(mouthTarget[0]!, 0.91, max(returning, a[4]! * 0.79));
    mouthTarget[1] = max(mouthTarget[1]!, 0.58 * kick, 0.35 * spill);
    for (let k = 0; k < 4; k++) mouth[k] = gaze[14 + k]!.to(mouthTarget[k]!, k === 1 ? 29 : 22, 0.94);

    if (action === "pearl") {
      stage[0] = gtime;
      pearlLight = 1;
    } else {
      pearlLight = max(0, pearlLight - step / 0.18);
      if (pearlLight === 0) stage[0] = 0;
    }
    stage[1] = t;
    stage[2] = ease(pearlLight);
    face[0] = factor;
    face[1] = gaze[5]!.to(a[5]!, 24);
    face[2] = gaze[6]!.to(a[6]!, 46, 0.85, switched);
    face[3] = gaze[7]!.to(a[7]!, 46, 0.85, switched);
    const flash = gaze[8]!.to(a[8]! + spill + 0.78 * returning, 16);
    const heat = gaze[9]!.to(a[9]!, 12);
    dye[0] = contact;
    dye[1] = 0.149 * sin(t * 0.766 - 0.72) + 0.102 * core[0]! + 0.053 * heat;
    dye[2] = 0.47 + 0.426 * sin(0.912 * t + 0.33 * cos(t * 0.76)) + 0.176 * heat;
    dye[3] = 0.53 * sin(t * 0.96 + 0.8) + 0.32 * heat;
    light[0] = flash;
    light[1] = core[0]!;
    light[2] = core[1]!;
    light[3] = heat;
  }

  let volumeTarget = 1;
  const row = new Float64Array(22);

  function volume(): number {
    let total = 0;
    for (let iy = 0; iy < 25; iy++) {
      const y = (iy - 12) * 0.075;
      row.fill(-2);
      for (let j = 0; j < rig.length; j += 4) {
        const dy = y - rig[j + 1]!;
        const span = shape[j + 3]!;
        const along = span > 0 ? (ease(span / 0.043) * shape[j + 1]!) / (1 + shape[j + 1]! ** 2) : 0;
        const end = span > 0 ? 0 : abs(dy);
        const peak = shape[j]! + min(0, span) - end * end * rig[j + 3]!;
        if (peak < -shape[j + 2]!) continue;
        const x = rig[j]! + shape[j + 1]! * dy;
        const k = shape[j + 2]!;
        const inv = 1 / k;
        const a = rig[j + 2]!;
        for (let ix = 0; ix < row.length; ix++) {
          const dx = (ix - 10.5) * 0.075 - x;
          const tip = span > 0 ? max(0, abs(dy + along * dx) - span) : 0;
          const value = peak - dx * dx * a - tip * tip * rig[j + 3]!;
          const prev = row[ix]!;
          const h = max(0, 1 - abs(value - prev) * inv);
          row[ix] = max(prev, value) + (k / 16) * h * h * h * (4 - h);
        }
      }
      for (let ix = 0; ix < row.length; ix++) total += sqrt(max(0, row[ix]!));
    }
    return total * 0.075 * 0.075 * 2;
  }

  for (let i = 0; i < 12; i++) tick();
  return id;
}
