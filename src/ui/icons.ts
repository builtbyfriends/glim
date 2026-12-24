// Minimal anti-aliased vector stroke icons rendered in the single Metal pass.
import type { HudLine } from "../metal/renderer";

export type IconId =
  | "replay"
  | "sun"
  | "eye"
  | "eyeOff"
  | "mask"
  | "play"
  | "pause"
  | "grid"
  | "focus";

function polyline(out: HudLine[], cx: number, cy: number, size: number, pts: readonly [number, number][], stroke: number, color: number, alpha = 1, closed = false): void {
  const s = size / 24;
  const x0 = cx - size * 0.5;
  const y0 = cy - size * 0.5;
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    out.push({
      x1: x0 + pts[i]![0] * s,
      y1: y0 + pts[i]![1] * s,
      x2: x0 + pts[i + 1]![0] * s,
      y2: y0 + pts[i + 1]![1] * s,
      stroke,
      color,
      alpha,
    });
  }
  if (closed && n > 2) {
    out.push({
      x1: x0 + pts[n - 1]![0] * s,
      y1: y0 + pts[n - 1]![1] * s,
      x2: x0 + pts[0]![0] * s,
      y2: y0 + pts[0]![1] * s,
      stroke,
      color,
      alpha,
    });
  }
}

function arc(
  out: HudLine[],
  cx: number,
  cy: number,
  size: number,
  ax: number,
  ay: number,
  r: number,
  a0: number,
  a1: number,
  steps: number,
  stroke: number,
  color: number,
  alpha = 1,
): void {
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    pts.push([ax + Math.cos(a) * r, ay + Math.sin(a) * r]);
  }
  polyline(out, cx, cy, size, pts, stroke, color, alpha, false);
}

export function pushIcon(out: HudLine[], name: IconId, cx: number, cy: number, size: number, color: number, alpha = 1): void {
  const st = Math.max(1.35, size * 0.095);
  const seg = (x1: number, y1: number, x2: number, y2: number) =>
    polyline(out, cx, cy, size, [[x1, y1], [x2, y2]], st, color, alpha);

  switch (name) {
    case "replay":
      arc(out, cx, cy, size, 12, 12, 7.5, -Math.PI * 0.78, Math.PI * 0.88, 14, st, color, alpha);
      polyline(out, cx, cy, size, [[4.5, 4.5], [4.5, 9.8], [9.8, 9.8]], st, color, alpha);
      break;
    case "sun":
      arc(out, cx, cy, size, 12, 14.5, 4.5, Math.PI, Math.PI * 2, 10, st, color, alpha);
      seg(3, 18.5, 21, 18.5);
      seg(12, 3.5, 12, 6.5);
      seg(5.2, 6.2, 7.3, 8.3);
      seg(18.8, 6.2, 16.7, 8.3);
      seg(3, 14, 5.2, 14);
      seg(18.8, 14, 21, 14);
      break;
    case "eye":
      arc(out, cx, cy, size, 12, 17, 10.5, -Math.PI * 0.76, -Math.PI * 0.24, 10, st, color, alpha);
      arc(out, cx, cy, size, 12, 7, 10.5, Math.PI * 0.24, Math.PI * 0.76, 10, st, color, alpha);
      arc(out, cx, cy, size, 12, 12, 2.8, 0, Math.PI * 2, 10, st, color, alpha);
      break;
    case "eyeOff":
      arc(out, cx, cy, size, 12, 17, 10.5, -Math.PI * 0.76, -Math.PI * 0.24, 10, st, color, alpha);
      arc(out, cx, cy, size, 12, 7, 10.5, Math.PI * 0.24, Math.PI * 0.76, 10, st, color, alpha);
      arc(out, cx, cy, size, 12, 12, 2.8, 0, Math.PI * 2, 10, st, color, alpha);
      seg(4.5, 4.5, 19.5, 19.5);
      break;
    case "mask":
      arc(out, cx, cy, size, 12, 12, 7.8, 0, Math.PI * 2, 16, st, color, alpha);
      seg(12, 4.2, 12, 19.8);
      seg(15.2, 6.5, 15.2, 17.5);
      seg(17.5, 9.2, 17.5, 14.8);
      break;
    case "play":
      polyline(out, cx, cy, size, [[7.5, 5.5], [18.5, 12], [7.5, 18.5]], st * 1.15, color, alpha, true);
      break;
    case "pause":
      seg(8.5, 5.5, 8.5, 18.5);
      seg(15.5, 5.5, 15.5, 18.5);
      break;
    case "grid":
      polyline(out, cx, cy, size, [[4.5, 4.5], [10, 4.5], [10, 10], [4.5, 10]], st, color, alpha, true);
      polyline(out, cx, cy, size, [[14, 4.5], [19.5, 4.5], [19.5, 10], [14, 10]], st, color, alpha, true);
      polyline(out, cx, cy, size, [[4.5, 14], [10, 14], [10, 19.5], [4.5, 19.5]], st, color, alpha, true);
      polyline(out, cx, cy, size, [[14, 14], [19.5, 14], [19.5, 19.5], [14, 19.5]], st, color, alpha, true);
      break;
    case "focus":
      polyline(out, cx, cy, size, [[3.5, 5], [20.5, 5], [20.5, 19], [3.5, 19]], st, color, alpha, true);
      seg(15, 5, 15, 19);
      break;
  }
}
