// A line of tension across the glass opens ever so slightly on an intake
// of breath. Expression is deliberately spare while a task is in progress.
const { min, max, exp, sin } = Math;

function ease(x: number): number {
  x = min(1, max(0, x));
  return x * x * (3 - 2 * x);
}

function bump(a: number, c: number, w: number): number {
  return exp(-(((a - c) / w) ** 2));
}

export function expression(key: string, a: number, met: number, t: number, g: Float64Array, out: Float32Array): void {
  const beat = (c: number, w: number) => bump(a, c, w);
  const hold = (a0: number, b: number, c: number, d: number) => ease((a - a0) / (b - a0)) * ease((d - a) / (d - c));
  let curve = 0.34 + 0.099 * sin(t * 1.6);
  let part = 0;
  let bias = 0.14 * sin(t);
  let size = 0.56;
  switch (key) {
    case "ready":
      curve += 0.17 * g[4]! - 0.17 * g[14]!;
      part = 0.34 * g[14]!;
      break;
    case "listening":
      curve = 0.245 + 0.052 * sin(t * 1.34) + 2.42 * g[4]!;
      bias = 0.09 * g[6]!;
      size = 0.51 + 0.67 * g[4]!;
      break;
    case "waiting":
      curve = 0.19 + 0.44 * g[4]! - 0.1 * g[7]!;
      part = 0.13 * ease(g[7]!);
      bias = 0.36 * g[6]!;
      size = 0.46;
      break;
    case "thinking":
      curve = 0.17 - 0.22 * g[14]! + 0.69 * g[4]!;
      part = 0.38 * ease((g[3]! - 1.05) / 0.24);
      bias = 0.52 * g[6]!;
      size = 0.43 + 0.41 * g[4]!;
      break;
    case "working":
      curve = 0.091 + 0.8 * g[4]!;
      bias = 0.39 * g[6]!;
      size = 0.422 + 0.38 * g[4]!;
      break;
    case "curious":
      curve = 0.28 - 0.29 * g[14]! + 0.71 * g[4]!;
      part = 0.49 * hold(0.53, 0.7, 2.41, 2.82);
      size = 0.5 + 0.33 * g[4]!;
      break;
    case "startled":
      part = 0.47 * beat(0.404, 0.144) + 0.91 * hold(0.57, 0.756, 1.64, 2.34) + 0.37 * beat(3.23, 0.28);
      size = 0.4 + 0.21 * part;
      curve = 0.33 - 0.65 * hold(0.255, 0.521, 3.21, 3.99);
      break;
    case "joy":
      curve = 0.56 + 0.43 * hold(0.19, 0.55, 3.03, 3.88);
      part = 0.8 * beat(0.89, 0.33) + 0.77 * beat(1.73, 0.42) + 0.42 * beat(2.5, 0.28);
      size = curve;
      break;
    case "love":
      curve = 0.42 + 0.51 * hold(0.17, 0.55, 2.44, 2.91);
      size = curve * 0.88;
      part = 0.18 * beat(1.86, 0.3);
      break;
    case "sad":
      curve = 0.23 - 1.06 * hold(0.09, 0.69, 4.21, 5.51);
      size = 0.53 + 0.15 * beat(3.2, 0.46);
      bias = 0.34 * beat(2.42, 0.44);
      part = 0.22 * beat(2.77, 0.29);
      break;
    case "frustrated":
      curve = 0.16 - 0.86 * hold(0.03, 0.33, 2.84, 3.86);
      part = 0.41 * beat(3.124, 0.376);
      size = 0.54 + 0.12 * beat(2.381, 0.24);
      bias = -0.45 * g[6]!;
      break;
    case "highFive": {
      const oops = met < 0 ? hold(2.87, 3.32, 3.65, 4.22) : 0;
      const win = met < 0 ? 0 : hold(met + 0.076, met + 0.171, met + 0.599, met + 1.08);
      curve = 0.44 + 0.36 * hold(0.35, 0.81, 2.23, 3.02) - 0.56 * oops + 0.37 * win;
      size = 0.546 + 0.211 * hold(0.4, 0.83, 2.7, 3.16) + 0.248 * win - 0.138 * oops;
      part = 0.292 * beat(0.833, 0.22) + 0.174 * beat(2.21, 0.25) + 0.826 * win + 0.286 * oops;
      bias = 0.22 * sin(2 * t) + 0.198 * oops;
      break;
    }
    case "drowsy":
      curve = 0.29 - 0.43 * beat(0.96, 0.453);
      part = 0.72 * beat(1, 0.31) + 0.31 * beat(2.71, 0.571);
      size = 0.42 + 0.13 * part;
      break;
    case "pearl": {
      const reach = hold(1.26, 1.77, 2.28, 2.63);
      const miss = hold(4.41, 5.16, 5.67, 6.13);
      const worry = hold(5.91, 6.27, 8.23, 8.71);
      const love = hold(8.46, 9.314, 11.21, 11.84);
      curve = 0.26 + 0.49 * reach - 0.51 * beat(3.76, 0.562) - 0.92 * miss - 0.88 * worry + 0.74 * love;
      part =
        0.46 * beat(1.12, 0.31) +
        0.36 * beat(2.8, 0.211) +
        0.54 * beat(4.55, 0.284) +
        0.775 * hold(5.81, 5.97, 6.51, 6.891) +
        0.41 * beat(8.65, 0.26) +
        0.26 * beat(9.724, 0.22);
      size = 0.54 + 0.25 * love + 0.21 * reach;
      bias = -0.426 * beat(3.381, 0.61);
      break;
    }
  }
  out[0] = curve;
  out[1] = part;
  out[2] = bias;
  out[3] = size;
}
