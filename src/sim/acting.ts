// @ts-nocheck — procedural acting choreography math for Glim characters.
export interface Score {
  values: Float64Array;
  gaze: Float64Array;
  spans: Float64Array;
  lens(i: number, x: number, y: number, w: number, h: number, z: number, shear?: number, soft?: number): void;
  prepare(which: string, t: number, age: number, beat: number, mode: string, dir: number, lean: number, met: number, voice: Float32Array | number[] | null): void;
}
import { perform } from './performance'
const { sin, cos, PI, min, max, exp, sqrt } = Math,
  TAU = 2 * PI
export const duration = 7.5
const unit = (v) => min(1, max(0, v))
function ramp(t, a, b) {
  const u = unit((t - a) / (b - a))
  return u * u * (3 - 2 * u)
}
function pulse(t, c, d) {
  return exp(-(((t - c) / d) ** 2))
}
function hold(t, a, b, c, d) {
  return ramp(t, a, b) * ramp(t, d, c)
}
// Shared by every actor. Only the moving spans are local.
const roots = [-0.283, -0.088, 0.11, 0.289]
const fingers = [0.497, 0.531, 0.492, 0.392]
const slants = [-0.233, -0.064, 0.141, 0.423]
const currents = [14, 16, 17]
const delay = [0, 0.009, 0.022, 0.056]
const ends = [7, 8, 9, 10, 14]
const flicks = [7, 8, 9, 10, 14, 16, 17]
const moonArc = [9, 8, 7, 6, 5, 4, 1, 0, 2, 3, 10, 13, 14, 16, 17]
const waveTips = [8, 9, 10, 13, 14, 15, 16, 17]
const gears = [4, 5, 6, 7, 8, 9, 13, 15, 14, 16, 10, 17, 2, 3]
const questionPath = [
  [0.009, 0.101, 0.098],
  [0.041, 0.208, 0.098],
  [0.161, 0.263, 0.102],
  [0.277, 0.343, 0.114],
  [0.327, 0.459, 0.116],
  [0.278, 0.565, 0.122],
  [0.151, 0.649, 0.126],
  [0.002, 0.676, 0.129],
  [-0.149, 0.646, 0.124],
  [-0.283, 0.571, 0.117],
  [-0.348, 0.437, 0.122],
]

const track = [
  // A hot fold travels up the right flank, breaks away and cools.
  [0, 0.27, -0.32, 0.24, 1.13],
  [0.72, 0.415, 0.005, 0.222, 1.21],
  [1.28, 0.44, 0.334, 0.177, 1.19],
  [1.8, 0.467, 0.624, 0.127, 1.06],
  [2.49, 0.31, 0.782, 0.134, 0.93],
  [2.95, 0.14, 0.797, 0.129, 1.02],
  [3.73, -0.24, 0.731, 0.142, 0.94],
  [4.05, -0.325, 0.614, 0.139, 1.05],
  [4.39, -0.342, 0.342, 0.155, 1.22],
  [4.7, -0.34, 0.069, 0.185, 1.09],
  [5.36, -0.436, -0.164, 0.227, 1.16],
  [6.21, -0.272, -0.37, 0.233, 0.97],
  [6.91, -0.044, -0.419, 0.239, 1.02],
]
// Nonuniform Hermite spline, matching velocities through the loop boundary.
function bead(t) {
  let i = 0
  while (i < track.length - 1 && track[i + 1][0] <= t) i++
  const n = track.length,
    A = track[(i + n - 1) % n],
    B = track[i],
    C = track[(i + 1) % n],
    D = track[(i + 2) % n]
  const a = A[0] - (i === 0 ? duration : 0),
    b = B[0],
    c = C[0] + (i === n - 1 ? duration : 0),
    d = D[0] + (i >= n - 2 ? duration : 0)
  const u = (t - b) / (c - b),
    v = 1 - u
  return B.map((x, j) =>
    j === 0
      ? t
      : x * v * v * (1 + 2 * u) +
        C[j] * u * u * (1 + 2 * v) +
        u * v * (c - b) * ((v * (C[j] - A[j])) / (c - a) - (u * (D[j] - x)) / (d - b)),
  )
}

// One continuously moving pool. A take specifies where the glass wants to go.
// Each section carries its own momentum, even when the performance changes.
export function score(): Score {
  const values = new Float64Array(19 * 7),
    gaze = new Float64Array(16)
  function lids(slope, offset, level, curve) {
    gaze[10] = slope
    gaze[11] = offset
    gaze[12] = level
    gaze[13] = curve
  }
  function lens(i, x, y, w, h, z, shear = 0, soft = z * z * 1.92) {
    const k = i * 7
    values[k] = x
    values[k + 1] = y
    values[k + 2] = w
    values[k + 3] = h
    values[k + 4] = z
    values[k + 5] = shear
    values[k + 6] = soft
  }
  function lookAt(x, y, tilt, open, smile, brow, tx, ty, flash = 0, heat = 0) {
    gaze[0] = x
    gaze[1] = y
    gaze[2] = tilt
    gaze[3] = open
    gaze[4] = smile
    gaze[5] = brow
    gaze[6] = tx
    gaze[7] = ty
    gaze[8] = flash
    gaze[9] = heat
  }
  function drift(t, mode, clock, dir = 1) {
    t = ((t % duration) + duration) % duration
    const phase = (TAU * t) / duration
    const [, u, v, r, strain] = bead(t)
    const x = u + 0.044 * sin(clock * 1.16),
      y = v + 0.018 * cos(clock * 0.9)
    const puff = (c, w) => pulse(t, c, w),
      gate = (...args) => hold(t, ...args)
    const startled = mode === 'startled',
      drowsy = mode === 'drowsy'
    // One intent per take. The gaze, crest and lower reservoir take turns.
    const find = gate(1.45, 1.81, 3.95, 4.52),
      eyeFind = gate(1.24, 1.43, 4.05, 4.51)
    const reach = gate(1.82, 2.58, 2.68, 3.29)
    const catchIt = gate(3.11, 3.86, 4.13, 4.66)
    const flinch = puff(1.84, 0.212),
      shrink = gate(1.65, 1.99, 2.79, 4.13)
    const recoil = gate(1.483, 1.704, 2.59, 3.34)
    const brace = gate(3.52, 4.11, 4.41, 4.97)
    const heavy = gate(1.05, 2.7, 4.18, 4.67)
    const late = puff(4.83, 0.32)
    const hit = drowsy ? 4.5 : startled ? 4.32 : 4.13
    const impulse = puff(hit + 0.15, 0.2),
      wash = puff(hit + 0.51, 0.3),
      tail = puff(hit + 0.86, 0.39)
    const low = sin(clock * 0.924 - 0.44),
      roll = sin(clock * 1.46 + 0.62),
      slow = cos(clock * 1.73 - 0.76)
    const calm = mode === 'flow'
    const active = +(!startled && !drowsy && !calm)
    const dx = sin(clock + 0.21) * 0.048 - 0.031 * roll
    let look = eyeFind,
      lean = 0.43 * x * find + 0.059 * reach - 0.068 * catchIt
    let rise = 0.059 * reach + 0.047 * catchIt - 0.045 * puff(1.67, 0.18)
    let gather = 0.045 * reach + 0.044 * catchIt,
      flatten = 0.083 * impulse
    let tilt = -0.51 * x * find - 0.112 * reach + 0.12 * catchIt
    let open = 1 + 0.164 * eyeFind,
      joy = 0.91 * gate(4.32, 4.63, 5.04, 5.78)
    let blink = max(puff(1.34, 0.069), puff(4.23, 0.083), puff(6.73, 0.077))
    if (calm) {
      // A quiet pass between reactions. Let the drop take a glance
      // while an opposing current slides down through the lower half.
      const current = gate(0.24, 1.2, 5.54, 7.38)
      lean = current * (-0.076 * low + 0.035 * roll)
      rise = current * (0.043 * roll - 0.031 * find)
      gather = 0.047 * low * current
      flatten = 0.037 * impulse
      look = gate(1.76, 2.09, 3.69, 4.17) * 0.78
      tilt = -0.243 * x * look + 0.11 * slow * current
      blink = max(puff(4.09, 0.09), puff(6.91, 0.071))
      open = 1 + 0.106 * look
      joy = 0.22 * wash
      const stream = gate(0.17, 1.08, 5.46, 7.23)
      lens(
        15,
        0.25 + 0.165 * sin(1.25 * clock),
        -0.28 - 0.147 * cos(1.6 * clock),
        0.218 * stream,
        0.231 * stream,
        0.195 * stream,
        0.27 * roll,
      )
      lens(
        6,
        -0.32 - 0.074 * cos(1.12 * clock),
        0.038 + 0.198 * sin(1.4 * clock),
        0.176 * stream,
        0.213 * stream,
        0.163 * stream,
        -0.33 * low,
      )
    } else if (startled) {
      lean = -0.413 * recoil + 0.249 * brace + 0.055 * wash
      rise = 0.141 * flinch + 0.153 * recoil - 0.019 * shrink - 0.085 * brace
      gather = 0.11 * recoil - 0.03 * shrink - 0.126 * brace
      flatten = -0.104 * recoil + 0.023 * shrink + 0.17 * brace + 0.063 * impulse
      tilt = 0.361 * recoil - 0.325 * brace
      look = gate(1.52, 1.68, 3.97, 4.13) + 0.33 * gate(4.71, 4.93, 5.32, 5.55)
      open = 1 + 0.307 * look
      blink = max(gate(3.96, 4.073, 4.37, 4.67), puff(5.32, 0.078))
      joy = 0
    } else if (drowsy) {
      lean = -0.171 * heavy - 0.077 * late
      rise = -0.192 * heavy + 0.113 * late
      gather = -0.203 * heavy + 0.148 * late
      flatten = 0.228 * heavy + 0.055 * impulse
      tilt = 0.082 * heavy + 0.32 * late - 0.059 * tail
      open = 0.65 - 0.42 * heavy + 0.52 * late
      joy = 0.43 * gate(5.31, 5.82, 6.16, 6.76)
      look = 0.75 * gate(4.41, 4.65, 5.07, 5.92)
      blink = max(gate(2.76, 3.43, 4.48, 4.68), gate(5.24, 5.52, 5.85, 6.6), puff(0.77, 0.12))
    }
    // A thought has a beginning, a fixation and a consequence. Keep the
    // stare uninterrupted through recoil. After the catch, check the source.
    const wonder = active * gate(1.58, 1.99, 2.54, 3.07)
    const check = +startled * gate(4.63, 4.82, 5.14, 5.7)
    const fight = +drowsy * puff(1.751, 0.366)
    const sigh = +drowsy * gate(2.21, 3.33, 3.62, 4.59)
    const sleepy = +drowsy * gate(0.14, 1.46, 4.5, 4.78)
    const trackDrop = gate(1.71, 2.21, 3.67, 4.21)
    if (startled) {
      lean += 0.112 * check
      tilt -= 0.185 * check
      rise += 0.077 * check
      open -= 0.28 * check
    }
    if (drowsy) {
      open += 0.33 * fight
      rise += 0.167 * fight - 0.04 * sigh
      gather += 0.096 * fight + 0.119 * sigh
      flatten -= 0.089 * fight + 0.059 * sigh
      tilt += 0.117 * fight - 0.277 * heavy - 0.211 * sigh
    }
    if (calm) {
      // A glance ahead of a drifting bead. The rim follows a little later.
      const peek = gate(1.43, 1.66, 2.41, 2.65)
      look += 0.32 * peek
      lean += 0.058 * gate(1.76, 2.16, 2.44, 2.94)
      tilt -= 0.099 * peek
      open -= 0.112 * gate(3.16, 3.42, 3.73, 3.94)
    }
    open -= 0.285 * wonder
    tilt -= 0.095 * wonder
    // Hold the upper silhouette on the idea while the reservoir
    // continues to pour underneath it.
    const thought = 0.9 * (startled ? gate(1.87, 2.04, 2.52, 2.72) : active * gate(2.21, 2.42, 2.81, 3.1))
    const hx = (1 - thought) * dx + lean - 0.037 * impulse + 0.043 * wash
    const hy = 0.001 + (1 - thought) * 0.036 * slow + rise - 0.07 * impulse + 0.033 * wash
    const heading = tilt + (1 - thought) * 0.061 * roll + 0.102 * impulse - 0.048 * wash

    // A slender top can lean far beyond the center of buoyancy while
    // the pool keeps flowing below. The returning impulse travels across it.
    const poolX =
      -0.091 * low +
      0.127 * wash +
      0.083 * tail +
      0.045 * slow +
      (drowsy ? 0.063 * heavy : startled ? -0.048 * recoil : 0)
    const poolY = -0.311 + 0.094 * roll - 0.06 * impulse - 0.114 * tail - 0.044 * reach * active
    const neck = 0.37 * (hx - poolX)
    lens(
      0,
      hx,
      hy,
      0.408 + 0.53 * flatten - 0.057 * reach * active,
      0.382 - 0.435 * flatten + 0.165 * gather,
      0.367,
      0.16 * roll + neck,
      0.18,
    )
    lens(
      1,
      0.58 * hx + 0.42 * poolX,
      hy * 0.4 - 0.146,
      0.374 + 0.84 * flatten,
      0.366 + 0.245 * gather,
      0.343,
      0.98 * (hx - poolX),
      0.146,
    )
    lens(
      2,
      poolX,
      poolY,
      0.371 + 1.12 * flatten,
      0.269 - 0.23 * flatten + 0.033 * slow,
      0.273,
      -0.34 * roll,
      0.12,
    )
    lens(
      3,
      0.267 * sin(clock * 1.24 - 0.68) + 0.089 * low,
      poolY - 0.113 - 0.064 * cos(clock * 2.1) + flatten * 0.28,
      0.21 + 0.027 * slow + 0.35 * flatten,
      0.198 + 0.029 * low,
      0.185,
      0.25 * slow,
      0.083,
    )
    // Lead the bead with a soft crest. Two low lips make a receiving hollow.
    const topX = hx + 0.086 * roll + 0.136 * reach * active - 0.045 * catchIt * active
    lens(
      5,
      topX,
      hy + 0.194 + gather - 0.06 * impulse,
      0.25 - 0.028 * reach * active,
      0.226 + 0.035 * low - 0.29 * flatten,
      0.201,
      0.233 * roll + 0.28 * lean,
      0.102,
    )
    const lip = catchIt * active
    lens(
      8,
      hx - 0.223 - 0.084 * lip,
      hy + 0.045 + 0.162 * lip - 0.143 * impulse,
      0.198,
      0.201 + 0.029 * lip,
      0.163,
      -0.23 - 0.15 * lip,
      0.082,
    )
    lens(
      9,
      hx + 0.164 + 0.044 * slow,
      hy + 0.029 + 0.083 * roll - 0.037 * flatten,
      0.224,
      0.244,
      0.186,
      0.25 * slow,
      0.084,
    )
    lens(
      10,
      poolX + 0.242 + 0.079 * wash,
      poolY + 0.045 + 0.182 * wash,
      0.227 + 0.018 * slow,
      0.226 - 0.055 * wash,
      0.19,
      -0.21 * roll,
      0.092,
    )
    const root = gate(0.42, 1.23, 1.39, 1.84),
      radius = 0.16 * root
    lens(
      14,
      0.069 + 0.249 * root,
      -0.126 + 0.349 * root,
      0.117 + radius * 0.21,
      0.135 + 0.16 * root,
      0.111 + 0.016 * root,
      0.38,
      0.053,
    )
    if (drowsy) {
      // The last warm pocket moves like a sleep bubble. It swells in
      // place on an exhale and sinks back into the temple on the inhale.
      const away = gate(0.08, 1.25, 4.73, 6.35)
      const snore = gate(2.38, 3.31, 3.56, 4.51)
      const air = gate(1.48, 2.15, 4.13, 4.67)
      const sx = x * (1 - away) + (hx + 0.163 * air + 0.244 + 0.079 * snore) * away
      const sy = y * (1 - away) + (hy + 0.195 + 0.143 * air + 0.238 * snore) * away
      const breath = (1 - away) * r + away * (0.148 - 0.077 * air + 0.103 * snore)
      lens(13, sx, sy, breath, breath * (1 + 0.108 * roll * air), breath, 0.079 * slow)
    } else {
      lens(13, x, y, r / sqrt(strain), r * strain, r, 0.105 * cos(phase * 3), r * r * 2.22)
    }

    // Aim toward the next contact while the heavier glass finishes turning.
    const ex = hx + 0.017 * roll + (drowsy ? -0.069 : 0.166 * x) * look + 0.06 * check + 0.024 * wonder
    const ey = hy + 0.01 + 0.086 * look - 0.025 * impulse - 0.032 * sleepy

    // A second, cooler fold keeps circulating while the gaze is held.
    const side = sin(clock * 1.14 - 0.71),
      drift = 0.5 + 0.5 * sin(clock * 1.29 + 0.6)
    lens(
      17,
      -0.264 + 0.128 * side,
      -0.293 + 0.347 * drift - 0.14 * heavy * +drowsy,
      0.195 + 0.036 * low,
      0.202 + 0.06 * drift,
      0.187,
      -0.26 * side,
      0.068,
    )
    // The lower glass continues feeding a side while the next bead forms.
    // Its path never reverses just because the upper current switches sides.
    const rest = 1 - hold(t, 0.21, 1.41, 4.64, 6.47)
    const turn = 1 + (dir - 1) * hold(t, 0.03, 1.03, 5.56, 7.44)
    if (turn !== 1)
      for (let i = 0; i < values.length; i += 7) {
        values[i] *= turn
        values[i + 5] *= turn
      }
    const weight = 0.5 + 0.5 * cos(clock * 1.71 - 0.64)
    const xFoot = 0.264 * sin(clock * 1.31 - 0.42) + 0.065 * low
    values[21] += (xFoot - values[21]) * rest
    values[22] -= 0.123 * rest * weight
    values[23] *= 1 - 0.143 * rest
    values[24] *= 1 + 0.091 * rest * weight
    values[26] -= 0.31 * rest * cos(clock * 1.29)
    const foldX = 0.354 * cos(clock * 0.948 + 0.3)
    lens(
      16,
      foldX * rest,
      -0.155 - 0.191 * rest + 0.114 * low,
      0.205 * rest,
      0.244 * rest,
      0.203 * rest,
      0.36 * roll,
      0.083 * rest * rest,
    )
    const asym = 0.282 * wonder + 0.097 * check - 0.139 * fight + 0.067 * calm * trackDrop
    lids(
      -0.32 * wonder - 0.394 * check,
      turn * asym,
      -0.84 * sleepy - 0.36 * wonder - 0.26 * check,
      -0.63 * sleepy + 0.35 * wonder,
    )
    // Counter-rotate the glint target for an elevated bead.
    gaze[14] = drowsy ? 0 : unit(look)
    const aimX = drowsy ? -0.7 * look : 1.47 * x * look + 0.79 * check
    const aimY = 0.94 * look - 0.39 * sleepy
    lookAt(
      ex * turn,
      ey,
      turn * heading,
      max(0.055, open * (1 - 0.99 * blink)),
      joy,
      startled ? -0.115 * look : 0,
      turn * (cos(heading) * aimX + sin(heading) * aimY),
      cos(heading) * aimY - sin(heading) * aimX,
      impulse + 0.39 * wash,
      0.45 * reach - 0.32 * heavy * +drowsy,
    )
  }

  // One pressure wave. The lower surface trails the crest as the
  // displaced glass pours across the next valley.
  // Allocate this short history only for a live listener. Each crest
  // passes a little of its pressure to its neighbours before receding.
  let current, undertow
  function listen(t, a, lean, voice) {
    if (voice) {
      current ??= new Float32Array(6)
      undertow ??= new Float32Array(6)
      for (let k = 0; k < 6; k++) {
        const side = (k - 2.5) * 0.4
        const near = voice[max(1, k)] + voice[min(6, k + 2)]
        const pressure = 0.36 * voice[0] + 0.56 * voice[k + 1] + 0.04 * near
        undertow[k] += (current[k] - undertow[k]) * (0.225 + 0.054 * side * lean)
        current[k] += (pressure - current[k]) * (0.605 + 0.29 * side * lean)
      }
    } else if (current) {
      current = undertow = null
    }
    const u = (a + 0.23 * sin(0.68 * a) + 0.12 * sin(1.07 * a)) % 8.8
    const attend = voice ? voice[0] : hold(u, 0.04, 0.68, 2.55, 3.46) + 0.75 * hold(u, 3.82, 4.71, 6.97, 8.37)
    const gather = voice ? max(0, current[2] - undertow[2]) : pulse(u, 0.7, 0.52) + 0.72 * pulse(u, 4.85, 0.75)
    const dip = pulse(u, 2.91, 0.23) + 0.61 * pulse(u, 7.31, 0.276)
    const easeUp = pulse(u, 3.32, 0.31) + 0.45 * pulse(u, 7.84, 0.32)
    const settle = pulse(u, 3.12, 0.29) + 0.58 * pulse(u, 7.59, 0.34)
    const blink = pulse(u, 2.87, 0.074) + 0.94 * pulse(u, 6.41, 0.071)
    const roll = sin(1.12 * t + 0.6 * sin(0.43 * t)),
      drift = sin(0.81 * t - 1.46)
    const breath = sin(1.86 * t + 0.39 * roll)
    const tilt = (0.046 + 0.044 * attend - 0.037 * dip) * lean - 0.03 * roll
    const hx = (0.081 + 0.014 * attend) * lean + 0.005 * drift
    const hy = 0.023 * breath - 0.044 * dip + 0.021 * easeUp
    const open = ramp(a, 0.095, 0.62)
    const spread = 0.5 + 0.5 * open
    // Speech comes in uneven phrases. A pressure front enters on the
    // speaker's side, then each trough responds a fraction of a beat later.
    const push = 6.84 * t + 1.24 * sin(2.33 * t) + 0.57 * cos(3.46 * t)
    const energy = 0.345 + 0.5 * attend + 0.16 * gather + 0.094 * sin(3.14 * t + 0.3 * roll)
    const receiver = lean * (1.42 - 0.42 * lean * lean)
    const right = 0.5 + 0.5 * receiver,
      left = 1 - right
    const wind = 0.022 * sin(t * 2.83) + 0.015 * receiver
    // The shallow waist carries all six peaks, including both eyes.
    lens(0, hx, hy, 0.314, 0.181, 0.227, tilt * 0.39, 0.045)
    lens(1, hx * 0.31, hy, 0.728 * spread, 0.104 + 0.013 * settle, 0.121, 0.032 * breath, 0.021)
    for (let k = 0; k < 6; k++) {
      const i = k - 2.5,
        side = i * 0.4,
        dist = side * side
      const p = push + 0.48 * sin(1.24 * t + i * 1.37),
        phase = 1.84 * i
      const peak = voice
        ? current[k]
        : right * (0.5 + 0.5 * sin(p + phase)) ** 2 + left * (0.5 + 0.5 * sin(p - phase)) ** 2
      const wake = voice
        ? undertow[k]
        : right * (0.5 + 0.5 * sin(p + phase - 0.69)) ** 2 + left * (0.5 + 0.5 * sin(p - phase - 0.69)) ** 2
      const wave = sin(2.75 * t + i * 1.12 + 0.38 * breath)
      const x = hx * (0.398 - 0.18 * dist) + spread * (0.278 * i + 0.008 * wave)
      const y = hy + 0.018 * sin(3.27 * t + i * 0.79) + 0.018 * side * lean
      // A live silence is a shallow, breathing pool. Replace the entire
      // demo pulse with measured energy, keeping the two surfaces coupled.
      const strength = voice ? 0.25 + 0.26 * (1 - dist) : (0.135 + 0.19 * (1 - dist)) * energy
      const root = voice
        ? 0.131 + 0.115 * (1 - dist) + 0.013 * wave
        : 0.179 + 0.222 * (1 - dist) + 0.023 * cos((i * PI) / 2) + 0.032 * wave - 0.065 * settle * (1 - dist)
      // As a syllable lands, bend the tips and let the leading edge
      // borrow height from the far side, then pour the excess back.
      const surge = voice ? peak - wake : 0
      const swell = voice ? 0.052 * wave * peak + 0.068 * surge * side * lean : 0
      const height = root + (peak + wake) * 0.5 * strength + swell
      const r = 0.087 + 0.007 * (1 - dist) - 0.007 * (peak + wake - 1)
      const curve = wind + 0.026 * wave - 0.11 * surge * lean
      const shift = y + (peak - wake) * 0.5 * strength
      const h = open * height + (1 - open) * 0.176
      const outer = k === 0 || k === 5
      lens(k + 2, x, shift, r, outer ? h : h - 0.031 * open, r * 1.52, curve, 0.012)
      if (outer) continue
      // Rounded crests trail the flow and fatten before they turn back.
      for (let j = 0; j < 2; j++) {
        const pol = j * 2 - 1
        const cap = 0.092 + 0.006 * wave + 0.009 * sin(p + phase * receiver - 0.94 + pol * 0.32)
        const sy = pol * (h - cap * 1.23)
        lens(
          waveTips[(k - 1) * 2 + j],
          x + sy * curve + 0.009 * sin(p + pol * 0.41),
          shift + sy,
          cap,
          cap * 1.35,
          cap * 1.37,
          curve,
          0.012,
        )
      }
    }
    const glance = hold(u, 0.04, 0.29, 2.58, 3.32) + 0.64 * hold(u, 4.08, 4.31, 6.77, 7.6)
    lids(-0.081 * attend, 0.039 * lean * attend, 0.23 * dip, 0.22 * settle)
    lookAt(
      hx + 0.025 * lean,
      hy + 0.022 + 0.015 * attend - 0.019 * dip,
      -tilt + 0.031 * roll - 0.054 * lean * dip,
      (1.035 + 0.084 * gather + 0.026 * attend) * (1 - 0.986 * blink),
      0.107 * settle,
      -0.034 * attend,
      lean * (0.16 + 0.265 * glance),
      0.077 + 0.111 * attend - 0.263 * dip,
      0.165 * settle + 0.09 * gather,
      0.174 * gather,
    )
  }

  // A liquid cloud loosens into two beads, then draws them back in.
  function think(t, a) {
    const u = (a + 0.105 * sin(0.92 * a)) % 5.36
    const swell = hold(u, 0.178, 0.996, 3.772, 4.896)
    const furrow = hold(u, 0.62, 1.24, 2.38, 2.739)
    const glance = hold(u, 2.28, 2.49, 2.94, 3.277)
    const collect = pulse(u, 4.201, 0.252)
    const flash = hold(u, 4.116, 4.356, 4.711, 5.239)
    const sweep = sin(t * 1.716 - 0.476)
    const low = cos(t * 1.37)
    const rock = 0.065 * sweep - 0.062 * furrow + 0.121 * glance
    const hx = 0.047 * swell + 0.049 * low - 0.104 * collect
    const hy = 0.056 + 0.146 * swell + 0.038 * sweep - 0.123 * collect + 0.049 * flash
    lens(0, hx, hy, 0.424, 0.325, 0.321, -rock, 0.118)
    lens(1, hx + 0.022 * sweep, hy - 0.051, 0.39, 0.241, 0.28, -rock, 0.108)
    // A travelling pulse fattens successive scallops without turning the cloud.
    for (let i = 0; i < 8; i++) {
      const angle = (i * TAU) / 8
      const wave = sin(2.84 * t - 2 * angle + 0.115 * sin(t))
      const phase = angle + 0.079 * sin(1.53 * t - angle)
      const c = cos(phase),
        s = sin(phase)
      const air = 0.018 * wave + 0.012 * sin(2.02 * t + angle)
      const x = (0.438 + 0.029 * swell + 0.024 * wave) * c + 0.024 * sin(1.81 * t) * s * s
      const y = (0.253 + 0.023 * swell + 0.022 * wave) * s
      const r = 0.184 + 0.011 * s * s + air + (i === 2 ? 0.047 + 0.013 * low : i === 6 ? 0.014 : 0)
      lens(
        i + 2,
        hx + x,
        hy + y + rock * x,
        r * 1.049,
        r * 0.988,
        r * 0.966,
        -0.086 * wave,
        0.014 + 0.008 * (1 - swell),
      )
    }
    // The light drop goes first. The heavier one returns first.
    const small = hold(u, 0.138, 1.121, 3.807, 4.842)
    const large = hold(u, 0.446, 1.442, 3.681, 4.272)
    const pull = pulse(u, 0.769, 0.18) + pulse(u, 3.987, 0.18)
    const drift = 0.064 * cos(2.126 * t + 0.314) + 0.024 * sin(3.3 * u) * swell
    const x1 = hx - 0.086 - (0.207 + drift) * large
    const y1 = hy - 0.176 - (0.49 + 0.024 * low + 0.023 * sin(3.53 * t - 0.69)) * large
    const x2 = hx - 0.118 - (0.425 + drift + 0.042 * sweep) * small
    const y2 = hy - 0.238 - (0.647 + 0.015 * low + 0.021 * sin(3.53 * t - 1.461)) * small
    const r1 = 0.124 + 0.008 * low + 0.009 * glance
    const r2 = 0.074 + 0.007 * sweep
    lens(13, x1, y1, r1, r1 * (1 + 0.18 * pull), r1, 0.061 + 0.179 * pull, 0.017)
    lens(15, x2, y2, r2, r2 * (1 + 0.19 * pull), r2, 0.094 * low, 0.004)
    const seek = hold(u, 0.053, 0.423, 3.843, 4.29)
    const check = hold(u, 2.76, 3.04, 3.664, 4.121)
    const blink = max(pulse(u, 0.395, 0.076), pulse(u, 4.017, 0.109))
    const pleased = hold(u, 4.529, 4.796, 4.934, 5.306)
    gaze[14] = check
    gaze[15] = hold(u, 2.914, 3.17, 3.289, 3.55)
    lids(
      -0.315 * furrow + 0.26 * glance,
      0.256 * furrow - 0.147 * glance,
      -0.226 * furrow + 0.41 * pleased,
      0.561 * pleased,
    )
    lookAt(
      hx + 0.026 * seek - 0.089 * check,
      hy + 0.019 * seek - 0.087 * check,
      rock - 0.086 * furrow + 0.123 * check,
      0.966 * (1 - 0.98 * blink) * (1 - 0.148 * furrow + 0.227 * flash),
      0.742 * pleased,
      0.12 * furrow,
      0.457 * seek - 1.115 * glance,
      0.565 * seek - 0.346 * glance,
      0.77 * flash,
      0.43 * swell,
    )
  }

  // The glass turns around a steady centre. Each pocket of liquid
  // compresses at the bottom, catches and pulls its neighbour through.
  function work(t, a) {
    const clock = a + 0.069 * sin(1.41 * t) + 0.147 * sin(0.86 * t)
    const stroke = (TAU * clock) / 4.92
    const beat = stroke * 6 + 0.76 * sin(stroke * 2)
    const study = (0.5 + 0.5 * cos(stroke - 3.18)) ** 12
    const catchUp = (0.5 + 0.5 * cos(beat + 0.09)) ** 4
    const look = (0.5 + 0.5 * cos(stroke - 3.65)) ** 27
    const roll = sin(1.67 * t + 0.4 * sin(0.88 * t)),
      drift = sin(1.07 * t - 0.88)
    const wobble = sin(2.38 * t + 0.54 * roll)
    const turn = 0.792 * stroke + 0.079 * sin(beat) - 0.302 * sin(stroke - 3.2) + 0.13 * roll
    // A load builds behind one lobe, then hot glass streams into the next pair.
    const load = (0.5 + 0.5 * cos(stroke - 3.42)) ** 6
    const cx = 0.049 * drift + 0.018 * roll + 0.007 * sin(beat)
    const cy = 0.004 + 0.054 * wobble - 0.022 * catchUp + 0.056 * study
    const x = cx + 0.024 * roll,
      y = cy - 0.011 + 0.023 * drift
    const core = 0.442 + 0.024 * study + 0.015 * wobble
    lens(0, x, y, core, 0.436 - 0.016 * wobble, 0.406, 0.069 * roll, 0.147)
    lens(1, cx, cy, core + 0.051, core + 0.042, 0.319, 0.041 * drift, 0.079)
    for (let k = 0; k < 7; k++) {
      const offset = (k * TAU) / 7
      const pull = sin(2.49 * t + offset * 2 + 0.65 * drift)
      const wave = (0.5 + 0.5 * cos(3 * stroke + offset - 0.45 * roll)) ** 6
      const softened = wave * (0.52 + 0.48 * load)
      const melt = load * (0.51 + 0.49 * sin(offset - turn - 1.2 * stroke))
      const angle = offset - turn + 0.027 * pull + 0.078 * softened
      const u = cos(angle),
        v = sin(angle)
      const squeeze = (0.5 - 0.5 * v) ** 9
      const surge = (0.5 + 0.5 * sin(2 * angle - 0.95 * t + 0.4 * sin(t))) ** 3
      const r =
        0.572 + 0.018 * pull + 0.026 * surge - 0.026 * squeeze - 0.037 * study - 0.071 * softened - 0.093 * melt
      const bend = 0.127 * pull - 0.143 * surge + 0.078 * drift - 0.182 * wave - 0.27 * melt
      const tangent = angle + bend
      const tx = cos(tangent),
        ty = sin(tangent)
      const width = 0.065 + 0.005 * roll + 0.012 * squeeze + 0.018 * softened + 0.025 * melt
      for (let d = 0; d < 2; d++) {
        const f = d * 2 - 1
        const run = r + f * (0.012 * wobble + 0.011 * pull - 0.023 * wave)
        ray(
          gears[2 * k + d],
          cx + run * u - f * ty * width,
          cy + run * v + f * tx * width,
          tx,
          ty,
          0.15 + 0.021 * surge + 0.008 * pull - 0.009 * squeeze,
          0.093 + 0.005 * roll + 0.006 * squeeze + 0.025 * softened + 0.022 * melt,
          0.119 + 0.01 * pull + 0.036 * softened,
          0.017 + 0.013 * softened,
        )
      }
    }
    const blink = (0.5 + 0.5 * cos(stroke - 2.74)) ** 270
    const scan = sin(beat / 2 + 0.48 * roll)
    lids(0.155 - 0.153 * study, -0.104 * study, -0.488 + 0.41 * study, 0.31 * look)
    lookAt(
      x + 0.025 * scan,
      y - 0.024 + 0.056 * study,
      0.073 * roll - 0.057 * scan + 0.106 * study,
      (0.85 + 0.25 * study) * (1 - 0.987 * blink),
      0.37 * look,
      0.082 - 0.112 * study,
      0.64 * scan,
      -0.66 + 0.74 * study,
      0.36 * catchUp + 0.11 * look,
      -0.16 * catchUp + 0.51 * study,
    )
  }

  // Inflate the two shoulders from a common pool. The pulse travels
  // through the cheeks to the point without growing a separate drop.
  function heart(t, a) {
    const breath = pulse(a, 0.175, 0.135)
    const open = hold(a, 0.135, 0.69, 2.18, 3.01)
    const fall = pulse(a, 2.69, 0.3)
    const beat = pulse(a, 0.88, 0.175) + 0.69 * pulse(a, 1.36, 0.207)
    const echo = pulse(a, 1.078, 0.194) + 0.66 * pulse(a, 1.58, 0.229)
    const roll = sin(1.57 * t + 0.22 * sin(t)),
      flow = sin(2.22 * t)
    const x = 0.034 * roll
    const y = 0.01 - 0.079 * breath + 0.034 * beat - 0.032 * echo - 0.067 * fall
    const slant = 0.075 * roll + 0.079 * (beat - echo)
    const turn = 0.029 * flow + 0.036 * (beat - echo)
    lens(0, x, y, 0.424 + 0.01 * echo, 0.382 - 0.078 * open, 0.37, slant, 0.172)
    lens(1, x - 0.149 * slant, y - 0.105, 0.392 - 0.105 * open, 0.324 - 0.04 * open, 0.284, slant, 0.1)
    lens(
      2,
      x - 0.266 * slant,
      y - 0.234 - 0.031 * echo,
      0.354 - 0.162 * open,
      0.274 - 0.066 * open,
      0.207,
      slant,
      0.068,
    )
    lens(
      3,
      x - 0.341 * slant,
      y - 0.329 - 0.042 * open - 0.035 * echo,
      0.245 - 0.133 * open,
      0.188 - 0.059 * open,
      0.137,
      slant,
      0.034,
    )
    for (let i = 0; i < 2; i++) {
      const d = 2 * i - 1
      const fill = hold(a, 0.137 + 0.067 * i, 0.627 + 0.081 * i, 2.162 + 0.092 * i, 2.924 + 0.08 * i)
      const swell = fill * (0.035 * beat - 0.012 * echo)
      const span = 0.182 + 0.144 * fill + swell
      const lift = 0.111 + 0.129 * fill + swell
      lens(
        4 + i,
        x + span * d + slant * lift,
        y + lift + turn * d,
        0.25 + 0.094 * fill + swell * 0.52,
        0.269 + 0.078 * fill + swell * 0.51,
        0.234 + 0.049 * fill,
        slant + d * (0.079 + 0.053 * fill),
        0.093 - 0.041 * fill,
      )
      lens(
        6 + i,
        x + (0.158 + 0.069 * fill) * d - 0.104 * slant,
        y - 0.072 + turn * d * 0.46,
        0.23 + 0.018 * fill,
        0.292 + 0.046 * fill,
        0.211,
        slant + d * (0.19 + 0.476 * fill),
        0.054,
      )
    }
    const smile = hold(a, 0.39, 0.69, 1.56, 1.83)
    const warm = hold(a, 0.26, 0.74, 2.33, 2.86)
    const blink = pulse(a, 0.154, 0.062) + pulse(a, 2.599, 0.09)
    lids(-0.103 * warm, 0.027 * roll, 0.55 * smile, 0.82 * smile)
    lookAt(
      x,
      y + 0.011 * echo + 0.043 * warm,
      -slant - 0.043 * flow,
      (1 - 0.28 * smile + 0.054 * open) * (1 - 0.967 * blink),
      smile,
      0,
      -0.12 * roll,
      0.124 + 0.141 * warm,
      0.78 * beat + 0.26 * open,
      0.53 * echo + 0.17 * warm,
    )
  }

  // The heel, palm and face share a pool. A pressure front rolls over its
  // upper edge and pulls up each fingertip, with the thumb arriving sideways.

  const spans = new Float64Array(5)
  function palm(t, a, met) {
    const hit = met < 0 ? -10 : a - met,
      fall = met < 0 ? 3.51 : met + 0.452
    const draw = pulse(a, 0.18, 0.122),
      lift = hold(a, 0.121, 0.528, fall + 0.046, fall + 0.773)
    const up = pulse(a, 0.55, 0.158),
      drift = sin(2.73 * t + 0.5 * sin(3.8 * t))
    const wait = 1 - ramp(hit, -0.04, 0.16),
      ask = pulse(a, 2.017, 0.264) * wait
    const droop = hold(a, 2.774, 3.36, 3.61, 4.224) * wait
    const slap = pulse(hit, 0.069, 0.078),
      press = pulse(hit, 0.138, 0.109)
    const kick = pulse(hit, 0.271, 0.117),
      back = pulse(hit, 0.462, 0.173)
    const drain = pulse(a, fall + 0.588, 0.197),
      settle = pulse(a, fall + 0.853, 0.225)
    const roll =
      lift * (0.035 + 0.155 * drift + 0.164 * up - 0.181 * ask + 0.219 * droop - 0.192 * kick + 0.085 * back) +
      0.056 * settle
    const x = 0.048 * lift + 0.025 * sin(t * 2.17) - 0.052 * ask + 0.023 * kick - 0.039 * drain
    const y =
      -0.034 -
      0.156 * lift -
      0.09 * draw +
      0.078 * up +
      0.047 * ask -
      0.069 * droop +
      0.043 * slap -
      0.098 * kick +
      0.059 * back -
      0.071 * drain +
      0.029 * settle +
      0.016 * sin(t * 3.37)
    const swell = 0.128 * slap + 0.14 * press - 0.121 * kick + 0.084 * back
    const width = 1 + 0.122 * draw + 0.134 * drain + swell
    const wide = 0.425 * width - 0.029 * lift
    const heel = 0.055 * sin(t * 2.96 - 0.8)
    lens(
      0,
      x,
      y,
      wide,
      0.394 - 0.03 * lift - 0.066 * draw + 0.023 * back + 0.038 * slap,
      0.34 - 0.045 * press,
      roll,
      0.149,
    )
    lens(
      1,
      x - 0.062 * lift - 0.174 * roll + heel,
      y - 0.173,
      0.338 * width,
      0.239 + 0.024 * drain + 0.019 * drift,
      0.26,
      -0.047,
      0.107,
    )
    lens(2, x - 0.194 * width, y - 0.093 + heel, 0.202 * width, 0.237, 0.181, -0.36, 0.061)
    lens(3, x + 0.198 * width, y - 0.06 - heel, 0.181 * width, 0.251, 0.179, 0.3, 0.066)
    // The face stays in the broad central pad even as the top rolls over.
    const crown = y + 0.135 + 0.069 * lift - 0.067 * draw + 0.025 * back
    const cx = x + 0.196 * roll
    lens(9, cx, crown, 0.378 * width, 0.177 + 0.064 * (1 - lift) + 0.038 * press, 0.179, 0.2 * roll, 0.056)
    const open = hold(a, 0.181, 0.567, fall, fall + 0.463)
    for (let i = 0; i < 4; i++) {
      const d = i - 1.5
      const lag = delay[i]
      const pour = hold(a, 0.186 + lag, 0.527 + lag, fall + 0.031 * (3 - i), fall + 0.385 + 0.032 * (3 - i))
      const ripple = sin(4.39 * t + i * 1.089)
      const bend = pulse(a, 1.15 + 0.092 * i, 0.164) + 0.846 * pulse(a, 2.3 - 0.081 * i, 0.182)
      const tip = pulse(hit, 0.268 + lag * 0.64, 0.106)
      const length =
        pour *
        (fingers[i] +
          0.028 * ripple -
          0.046 * bend +
          0.031 * up +
          0.058 * ask -
          0.085 * droop -
          0.066 * press -
          0.102 * tip +
          0.063 * back)
      const lean =
        roll +
        open *
          (slants[i] + 0.035 * sin(3.29 * t + 0.77 * i) + 0.031 * bend + 0.103 * d * slap + 0.038 * d * press)
      const rootX = cx + roots[i] * (0.61 + 0.39 * open) * width
      const rootY = crown + 0.012 - 0.016 * d * d - 0.201 * d * roll
      const r =
        0.093 -
        0.004 * (i === 3) +
        0.003 * (i === 0) +
        0.012 * (1 - pour) +
        0.021 * press +
        0.008 * bend +
        0.005 * ripple
      const half = max(0, 0.5 * length)
      spans[i] = half
      lens(4 + i, rootX + half * lean, rootY + half, r, r, r, lean, 0.011 + 0.005 * press)
      // A bulge rolls through each finger with the wave, then spills into the tip.
      const slip = 0.52 + 0.441 * sin(t * 4.76 + 0.93 * i + 0.7 * sin(1.58 * t))
      const l = length * slip,
        bulb = r + 0.004 + 0.003 * bend
      if (i > 0)
        lens(
          currents[i - 1],
          rootX + l * lean + 0.011 * ripple * pour,
          rootY + l,
          bulb,
          bulb * 1.25,
          bulb,
          lean * 0.8,
          0.0073,
        )
    }
    const thumb = hold(a, 0.155, 0.493, fall + 0.15, fall + 0.522)
    const stretch = 0.126 * thumb * (1 + 0.185 * press - 0.236 * droop + 0.111 * drift)
    const reach = -1.177 + 0.093 * drift - 0.32 * droop + 0.188 * ask - 0.091 * slap
    spans[4] = stretch
    const tx = x - (0.121 + 0.258 * thumb) * width
    const ty = y - 0.019 * thumb + 0.09 * roll + 0.022 * ask
    lens(8, tx + reach * stretch, ty + stretch, 0.119 + 0.018 * press, 0.12, 0.12, reach * thumb, 0.013)
    lens(10, x - (0.173 + 0.135 * thumb) * width, y - 0.035, 0.164, 0.222, 0.145, -0.54 * thumb, 0.035)
    // Contact expels two small drops from the outer edges. Their arcs
    // cross the contour again as the palm settles back into the body.
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1
      const s = hit - 0.057 * i,
        u = unit((s - 0.033) / (0.53 + 0.095 * i))
      const r = (0.066 - 0.012 * i) * hold(s, -0.009, 0.095, 0.497 + 0.082 * i, 0.62 + 0.107 * i)
      const bx = x + side * ((0.405 + 0.065 * (1 - i)) * (1 - u) + 0.302 * u + 1.004 * u * (1 - u))
      const by = y + 0.089 + 0.048 * i + (1.81 + 0.397 * i) * u * (1 - u)
      const strain = 1 + 0.371 * (1 - 2 * u) ** 2
      lens(i ? 15 : 13, bx, by, r / sqrt(strain), r * strain, r, 0.3 * side * (1 - 2 * u), r * r * 0.95)
    }
    const glance = hold(a, 0.053, 0.235, 0.522, 0.851)
    const blink = pulse(a, 0.184, 0.059) + 0.975 * pulse(a, 1.553, 0.071) + pulse(a, fall + 0.627, 0.098)
    const happy = hold(hit, 0.004, 0.089, 0.559, 0.773)
    lids(-0.165 * ask - 0.28 * droop, 0.109 * ask, 0.51 * happy + 0.119 * droop, happy - 0.266 * droop)
    lookAt(
      x - 0.021 * lift + 0.019 * roll,
      y + 0.082 + 0.021 * up - 0.022 * press,
      -0.79 * roll + 0.076 * draw - 0.093 * drain,
      (1 + 0.159 * up + 0.168 * ask - 0.153 * droop) * (1 - 0.957 * max(blink, slap)),
      happy,
      -0.077 * droop,
      -0.251 * glance + 0.614 * droop,
      0.84 * glance + 0.382 * droop,
      0.485 * up + 1.36 * press + 0.41 * back,
      0.51 * back + 0.197 * lift,
    )
  }

  // A squeeze, then five waves travel out from the same laughing belly.
  // Each tip follows the crest below it, so the arms flex on the way up.

  function ray(i, x, y, u, v, length, width, z, k) {
    const h = sqrt((length * v) ** 2 + (width * u) ** 2)
    lens(i, x, y, (length * width) / h, h, z, (u * v * (length ** 2 - width ** 2)) / (h * h), k)
  }
  function joy(t, a) {
    const gather = pulse(a, 0.256, 0.148),
      leap = pulse(a, 0.71, 0.261)
    const giggle = pulse(a, 1.562, 0.252),
      skip = pulse(a, 2.326, 0.192)
    const bounce = leap + 0.76 * giggle + 0.41 * skip
    const flare = hold(a, 0.272, 0.705, 2.59, 3.509)
    const land = pulse(a, 3.27, 0.259),
      tail = pulse(a, 3.704, 0.303)
    const drift = sin(t * 2.3),
      spin = 0.112 * drift - 0.217 * leap + 0.184 * giggle - 0.146 * skip - 0.116 * land
    const x = 0.046 * drift - 0.054 * leap + 0.045 * giggle
    const y =
      -0.066 -
      0.112 * gather +
      0.061 * flare +
      0.085 * bounce -
      0.104 * land +
      0.051 * tail +
      0.016 * sin(t * 3.16)
    const radius = 0.417 - 0.119 * flare
    lens(
      0,
      x,
      y,
      radius + 0.08 * gather + 0.064 * land,
      radius - 0.06 * gather + 0.019 * bounce,
      0.351 - 0.046 * flare,
      -0.16 * drift,
      0.122,
    )
    lens(
      1,
      x + 0.041 * drift,
      y - 0.176 + 0.125 * flare,
      0.393 - 0.144 * flare,
      0.264 - 0.043 * flare,
      0.268 - 0.048 * flare,
      0.111 * drift,
      0.113,
    )
    for (let i = 0; i < 5; i++) {
      const lag = i === 0 ? 0 : i === 2 || i === 3 ? 0.129 : 0.047
      const flow = hold(a, 0.232 + lag, 0.604 + lag, 2.59 + lag, 3.368 + lag)
      const angle =
        (i * TAU) / 5 + (i === 1 ? -0.045 : i === 4 ? 0.045 : 0) + spin + 0.054 * sin(3.31 * t + 1.28 * i)
      const wag = 0.076 * sin(4.39 * t + 1.17 * i) - 0.061 * giggle + 0.04 * leap
      const u = sin(angle),
        v = cos(angle)
      const outer = angle + wag
      const uu = sin(outer),
        vv = cos(outer)
      const crest =
        pulse(a - lag, 0.717, 0.184) + 0.926 * pulse(a - lag, 1.524, 0.238) + 0.58 * pulse(a - lag, 2.305, 0.182)
      const rip = sin(t * 4.67 + 1.53 * i)
      const root = 0.136 + flow * (0.215 + 0.031 * rip + 0.041 * crest)
      const tip = 0.209 + flow * (0.319 + 0.03 * rip + 0.058 * crest)
      const w = 0.201 - 0.042 * flow + 0.011 * rip
      ray(2 + i, x + root * u, y + root * v, u, v, 0.201 + flow * 0.047, w, 0.164, 0.048)
      ray(ends[i], x + tip * uu, y + tip * vv, uu, vv, 0.137 + 0.017 * crest, 0.108 + 0.011 * rip, 0.109, 0.02)
    }
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1,
        s = a - 0.115 * i
      const fly = hold(s, 0.742, 1.247, 1.539, 2.18)
      const angle = side * 1.25 + spin
      const r = (0.071 - 0.013 * i) * hold(s, 0.522, 0.865, 1.812, 2.279)
      lens(
        i ? 15 : 13,
        x + sin(angle) * (0.439 + 0.143 * fly) + side * 0.072 * fly,
        y + cos(angle) * 0.452 + 0.325 * fly,
        r,
        r * (1 + 0.38 * pulse(s, 0.905, 0.19)),
        r,
        -side * 0.22,
        r * r * 1.29,
      )
    }
    const laugh = hold(a, 0.437, 0.637, 2.642, 3.184)
    lookAt(
      x - 0.011 * spin,
      y + 0.014 - 0.018 * leap,
      -spin * 0.75,
      1 - 0.962 * gather - 0.82 * land,
      laugh,
      0,
      0.36 * (giggle - leap),
      0.363 + 0.21 * giggle,
      bounce + 0.4 * tail,
      0.81 * flare,
    )
    lids(0, 0.066 * drift, 0.766, laugh)
  }

  // A hanging drop. The lower body gives in first. The tip stretches,
  // follows it down and sends the last of its weight out across the floor.
  function sad(t, a) {
    const swallow = pulse(a, 0.614, 0.29)
    const wilt = hold(a, 0.413, 1.627, 3.969, 5.364)
    const down = hold(a, 0.26, 0.8, 4.148, 5.134)
    const melt = hold(a, 1.046, 2.237, 4.176, 5.112)
    const tryAgain = pulse(a, 2.578, 0.291)
    const fall = hold(a, 2.722, 3.235, 4.368, 5.337)
    const land = pulse(a, 3.276, 0.194)
    const rebound = pulse(a, 3.61, 0.2)
    const gather = pulse(a, 4.882, 0.32)
    const slow = sin(1.34 * t + 0.419),
      flow = cos(1.84 * t)
    const tremor = sin(14 * a) * pulse(a, 2.45, 0.47)
    const hx = 0.039 * flow + 0.023 * wilt - 0.024 * fall - 0.039 * tryAgain - 0.05 * gather
    const hy =
      -0.011 +
      0.109 * swallow -
      0.17 * wilt +
      0.094 * tryAgain -
      0.264 * fall -
      0.019 * land +
      0.027 * rebound +
      0.024 * slow +
      0.009 * tremor +
      0.079 * gather
    const pool = hold(a, 2.948, 3.498, 4.376, 5.324)
    const sag = hold(a, 0.526, 1.468, 3.101, 3.688)
    const rock = 0.116 * slow - 0.18 * sag + 0.09 * tremor
    lens(
      0,
      hx,
      hy,
      0.397 + 0.039 * melt + 0.076 * land - 0.045 * gather,
      0.382 + 0.012 * sag - 0.148 * fall + 0.059 * gather,
      0.364 - 0.065 * fall,
      rock,
      0.136 - 0.048 * fall,
    )
    lens(
      1,
      0.66 * hx,
      hy - 0.075 - 0.064 * pool,
      0.33 + 0.165 * pool,
      0.334 - 0.172 * fall,
      0.3 - 0.1 * pool,
      0.04 * slow,
      0.126 - 0.074 * fall,
    )
    const py = -0.268 - 0.05 * melt - 0.158 * pool - 0.096 * land + 0.029 * slow + 0.037 * rebound
    lens(2, 0.052 * flow, py, 0.339 + 0.211 * pool, 0.219 - 0.057 * pool, 0.201, 0.163 * slow, 0.072)
    for (let side = -1; side <= 1; side += 2) {
      const rush = hold(a, 2.958 + 0.058 * side, 3.52 + 0.108 * side, 4.422 + 0.091 * side, 5.402 - 0.05 * side)
      const ebb = pulse(a, 3.709 + 0.139 * side, 0.248)
      const radius = 0.156 + 0.053 * rush
      lens(
        side === 1 ? 3 : 17,
        side * (0.121 + 0.318 * rush + 0.045 * ebb) + 0.054 * flow,
        py + 0.049 - 0.089 * rush + 0.029 * ebb,
        radius + 0.051 * rush,
        radius - 0.065 * rush,
        0.144,
        0.21 * side * flow,
        0.053,
      )
    }
    // Follow the same spine with progressively slower flow at the tip.
    for (let i = 0; i < 7; i++) {
      const u = i / 6
      const draw = hold(a, 0.277 + 0.273 * u, 1.237 + 0.28 * u, 2.912 + 0.174 * u, 3.332 + 0.161 * u)
      const sway = sin(2.963 * a - 1.374 * u + 0.43)
      const lag = pulse(a, 3.176 + 0.166 * u, 0.233)
      const r = 0.29 - 0.23 * u + 0.022 * (1 - u) * sag + 0.008 * sway + 0.024 * u * lag
      const bend = (-0.165 + 0.152 * sway - 0.063 * swallow - 0.247 * lag) * u
      const tx = hx + draw * bend
      const level = 0.147 + 0.695 * u + 0.052 * u * sway + 0.108 * u * lag
      const ty = hy + 0.052 * (1 - draw) + draw * level
      const w = 0.111 + (r - 0.111) * draw
      const h = w + 0.083 * draw * (1 - 0.641 * u)
      lens(4 + i, tx, ty, w, h, w, 0.737 * bend - 0.124 * sag, 1.17 * w * w)
    }
    const glance = hold(a, 2.18, 2.36, 2.62, 2.83) + hold(a, 4.18, 4.63, 5.2, 5.56)
    const squeeze = hold(a, 2.77, 2.94, 3.32, 3.75)
    lookAt(
      hx + 0.037 * down - 0.03 * glance,
      hy - 0.058 * down + 0.058 * glance + 0.086 * pool + 0.032 * land,
      -0.212 * wilt + 0.05 * slow + 0.13 * tryAgain,
      (1 - 0.316 * down + 0.176 * glance + 0.104 * swallow) *
        (1 - 0.984 * max(squeeze, pulse(a, 0.84, 0.119), pulse(a, 4.19, 0.125))),
      0,
      -0.146 * down,
      0.32 * down - 0.43 * glance,
      -0.76 * down + 1.19 * glance,
      0.32 * land,
      -0.57 * melt,
    )
    lids(-0.575 * down, 0.067 * down * flow, -0.91 * down, -0.84 * down)
  }

  // Pressure travels from the face to three trailing tongues of glass.
  // The two flares outrun the heel, then the whole pool exhales.

  function frustrated(t, a) {
    const focus = hold(a, 0.07, 0.334, 2.563, 3.01)
    const brace = pulse(a, 0.399, 0.154) + 0.628 * pulse(a, 1.493, 0.149)
    const live = hold(a, 0.416, 0.863, 2.662, 3.28)
    const lunge = pulse(a, 0.856, 0.213) - 0.97 * pulse(a, 1.937, 0.31)
    const tremble = pulse(a, 2.484, 0.33) * sin(18.9 * a)
    const exhale = hold(a, 2.699, 3.179, 3.554, 4.44)
    const puddle = pulse(a, 3.384, 0.241)
    const hot = sin(a * 7.89)
    const wave = sin(2.33 * t)
    const x = 0.024 * wave + 0.107 * lunge + 0.036 * tremble - 0.061 * exhale
    const y = -0.041 - 0.122 * live - 0.126 * brace - 0.151 * exhale + 0.025 * wave
    lens(
      0,
      x,
      y,
      0.427 + 0.066 * brace - 0.039 * live + 0.066 * puddle,
      0.395 - 0.057 * brace - 0.066 * exhale,
      0.357,
      0.026 * hot,
      0.152,
    )
    lens(
      1,
      x * 0.669,
      y - 0.157,
      0.366 + 0.079 * puddle,
      0.251 + 0.018 * wave - 0.048 * exhale,
      0.266,
      -0.1 * lunge,
      0.12,
    )
    lens(2, x * 0.51 - 0.163, y - 0.113 + 0.032 * wave, 0.266, 0.255, 0.218, -0.257, 0.079)
    lens(3, x * 0.541 + 0.184, y - 0.094 - 0.025 * wave, 0.249, 0.271, 0.196, 0.245, 0.08)
    for (let i = 0; i < 4; i++) {
      const d = i / 3
      const flow = hold(a, 0.348 + 0.138 * d, 0.682 + 0.161 * d, 2.506 + 0.229 * d, 3.057 + 0.186 * d)
      const lick = sin(7.63 * a - 3.69 * d)
      const surge = pulse(a, 0.805 + 0.21 * d, 0.26) + pulse(a, 1.915 + 0.227 * d, 0.3)
      const px =
        x * (1 - 0.94 * flow) + flow * (0.095 * lick * d + 0.036 * sin(2.2 * t - 3 * d) - 0.026 + 0.048 * d)
      const py = y + 0.105 + flow * (0.146 + 0.563 * d + 0.084 * surge * d + 0.038 * lick * d)
      const r = 0.236 - 0.171 * d
      lens(
        i + 4,
        px,
        py,
        r,
        r + 0.102 - 0.034 * d,
        0.96 * r,
        -0.55 * flow * cos(7.63 * a - 3.69 * d),
        r * r * 1.251,
      )
    }
    for (let i = 0; i < 7; i++) {
      const side = i < 3 ? -1 : 1
      const d = i < 3 ? i / 2 : (i - 3) / 3
      const lift = hold(
        a,
        0.359 + 0.113 * d + 0.08 * side,
        0.716 + 0.171 * d + 0.082 * side,
        2.631 + 0.063 * d - 0.11 * side,
        3.072 + 0.101 * d - 0.136 * side,
      )
      const roll = sin(a * 7.83 - 2.51 * d + 1.12 * side)
      const surge =
        pulse(a, 0.807 + 0.14 * d - 0.108 * side, 0.218) + pulse(a, 1.964 + 0.151 * d + 0.171 * side, 0.29)
      const dx = lift * (0.295 + 0.134 * sin(d * 2.443) + 0.027 * roll * d)
      const r = 0.189 - 0.126 * d
      const px = x * (1 - 0.72 * lift) + side * dx
      const py = y + 0.04 + lift * (0.018 + d * (0.426 + 0.045 * side + 0.086 * surge + 0.053 * roll))
      lens(flicks[i], px, py, r, r + 0.069, 0.931 * r, side * (0.519 - 0.769 * d) + 0.201 * roll, r * r * 1.41)
    }
    // Two tiny embers shear off the shorter crests, then fold back in.
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1
      const age = a - (i ? 1.759 : 0.81)
      const q = unit(age / 0.776)
      const r = (0.051 + 0.011 * i) * hold(age, -0.11, 0.118, 0.626, 0.841)
      const bx = side * (0.364 + 0.068 * sin(5.498 * q)) + 0.036 * cos(t)
      const by = y + 0.352 + 0.099 * q + 1.612 * q * (1 - q)
      lens(i ? 15 : 13, bx, by, r, r * (1 + 0.497 * pulse(q, 0.23, 0.181)), r, -side * 0.325, 0.84 * r * r)
    }
    const blink = max(pulse(a, 0.452, 0.062), pulse(a, 1.522, 0.082), hold(a, 2.811, 3.081, 3.478, 3.781))
    lids(0.713 * focus, 0.051 * wave, -0.656 * focus, -0.473 * exhale)
    lookAt(
      x + 0.04 * lunge,
      y + 0.004 - 0.062 * exhale,
      -0.149 * lunge + 0.047 * wave + 0.136 * exhale,
      (1 - 0.428 * focus - 0.131 * exhale + 0.081 * lunge) * (1 - 0.978 * blink),
      0,
      0.142 * focus,
      0.57 * lunge,
      -0.107 * focus - 0.727 * exhale,
      live + 0.365 * tremble,
      1.43 * live - 0.332 * exhale,
    )
  }

  // The face stays in the heavy drop. A curl of glass rises above it,
  // briefly breaks free, then pours down through the same narrow throat.
  function curious(t, a) {
    const gather = pulse(a, 0.219, 0.143)
    const lift = hold(a, 0.234, 0.998, 3.51, 4.45)
    const breakaway = hold(a, 0.691, 1.128, 3.264, 3.869)
    const tip = pulse(a, 1.036, 0.22)
    const tick = pulse(a, 2.41, 0.219)
    const bob = pulse(a, 2.13, 0.188)
    const chase = pulse(a, 3.214, 0.172)
    const land = pulse(a, 4.294, 0.296)
    const sway = sin(2.54 * a + 0.23 * cos(t))
    const heave = 0.015 * cos(3.53 * a) + 0.018 * tip - 0.02 * bob + 0.026 * tick
    const x = 0.034 * sin(1.76 * t) + lift * (0.029 * sway - 0.036 * chase + 0.028 * bob)
    const y =
      0.024 * cos(t) -
      0.084 * gather -
      0.331 * lift -
      0.18 * breakaway -
      0.092 * land +
      0.036 * pulse(a, 4.821, 0.283) +
      0.017 * chase -
      0.019 * tick
    const tilt = -0.053 + lift * (-0.087 - 0.214 * sway + 0.33 * bob - 0.233 * tick)
    const h = 1 - 0.319 * lift - 0.135 * gather + 0.042 * tick
    const w = 1 - 0.413 * lift + 0.086 * gather - 0.043 * tip + 0.067 * bob
    lens(0, x, y, 0.414 * w, 0.371 * h, 0.341 * w, -0.11 * sway, 0.119 * w * w)
    lens(
      1,
      x + 0.023 * sway,
      y - 0.067 + 0.05 * lift,
      0.386 * w,
      0.314 * h,
      0.29 * w,
      -0.135 * sway,
      0.121 * w * w,
    )
    lens(
      2,
      x - 0.043 * sway,
      y - 0.16 + 0.149 * lift,
      0.354 * w,
      0.257 * h,
      0.24 * w,
      0.08 * sway,
      0.094 * w * w,
    )
    lens(
      3,
      x + 0.035 * sway,
      y - 0.1 + 0.101 * lift,
      0.287 * w,
      0.254 * h,
      0.195 * w,
      0.072 * sway,
      0.087 * w * w,
    )
    // Draw the arc from its throat to the moving free end.
    const path = questionPath
    const twist = (0.15 * sway - 0.12 * bob + 0.132 * tick) * lift
    const last = path.length - 1
    const front = last * hold(a, 0.321, 1.111, 3.659, 4.502)
    const buoyancy = hold(a, 0.196, 0.831, 3.64, 4.479)
    const reach = pulse(a, 2.931, 0.273)
    for (let i = 0; i < path.length; i++) {
      const pos = min(i, front)
      const j = min(last - 1, Math.floor(pos)),
        k = pos - j
      const l = path[j],
        next = path[j + 1]
      const px = l[0] + k * (next[0] - l[0]),
        py = l[1] + k * (next[1] - l[1])
      const f = pos / last
      const wave = sin(4.7 * a - 6 * f)
      const wet = 1 - ramp(i - front, 0.11, 1.25)
      const sx =
        x * 0.52 + buoyancy * (px + twist * py + 0.012 * wave + 0.026 * tick * f - 0.045 * reach * f * f)
      const sy =
        0.137 -
        0.11 * gather +
        buoyancy *
          (py -
            0.137 +
            heave +
            0.012 * wave +
            0.033 * sin(5.11 * a) * f * f * f -
            0.156 * (1 - breakaway) * (1 - f))
      const cap = pulse(f, 0.688, 0.158)
      const r = (0.15 + (l[2] + k * (next[2] - l[2]) - 0.15) * buoyancy + 0.006 * wave + 0.012 * tip * f) * wet
      // Keep dry stations submerged and tracking the tip before they emerge.
      lens(
        i < 7 ? 4 + i : i + 6,
        sx,
        sy,
        r * (1.04 + 0.062 * cap),
        r * (1.036 + 0.06 * cap),
        max(0.007, r * 1.12),
        0.06 * wave,
        r * r * 1.49,
      )
    }
    const glance = hold(a, 0.062, 0.235, 1.224, 1.44) + hold(a, 1.923, 2.151, 3.675, 4.233)
    const blink = max(
      pulse(a, 0.214, 0.062),
      pulse(a, 1.91, 0.061),
      pulse(a, 3.969, 0.074),
      pulse(a, 5.131, 0.072),
    )
    lids(0.228 * lift, 0.116 * sway, -0.1 * tick, -0.071 * bob)
    gaze[14] = 0.79 * glance
    gaze[15] = hold(a, 0.52, 0.99, 2.85, 3.737)
    lookAt(
      x + 0.022 * glance,
      y + 0.013 + 0.036 * glance,
      tilt,
      (1 + 0.127 * lift + 0.077 * tip - 0.179 * bob) * (1 - 0.975 * blink),
      0.211 * land,
      -0.14 * lift,
      0.14 * sway - 0.497 * glance,
      0.713 * glance,
      0.31 * tick,
      0.137 * tip,
    )
  }

  // Pour the sleeping glass into an arc. Each side overruns the head, then
  // breathes with a slight delay. A yawn lifts the top tip before it curls in.

  function moon(t, a) {
    const nod = pulse(a, 0.456, 0.24)
    const flick = pulse(a, 0.864, 0.174)
    const yawn = pulse(a, 1.13, 0.408)
    const rest = hold(a, 0.32, 1.521, 4.223, 5.431)
    const sleep = hold(a, 1.186, 1.801, 4.346, 4.835)
    const wake = pulse(a, 4.812, 0.345)
    const blink = pulse(a, 5.416, 0.094)
    const sink = pulse(a, 5.26, 0.28)
    const breath = sin((a - 1.3) * 3.059)
    const driftX = sin(1.7 * t)
    const cx = 0.034 * driftX + 0.128 * rest + 0.048 * flick - 0.074 * wake
    const cy =
      -0.046 - 0.163 * nod + 0.091 * yawn + 0.058 * breath * sleep + 0.067 * rest + 0.154 * wake - 0.109 * sink
    const roll = -0.636 + rest * (0.135 * sin(2.72 * a - 0.814) + 0.038 * driftX) + 0.17 * yawn - 0.19 * wake
    // Arc order runs from one tip through the cheek to the other.
    // Both tips drift past the face before settling back into the pool.
    for (let k = 0; k < moonArc.length; k++) {
      const i = moonArc[k]
      const v = (7 - k) / 7,
        d = Math.abs(v)
      const drape = hold(
        a,
        0.27 + 0.271 * d - 0.109 * v,
        1.148 + 0.212 * d - 0.127 * v,
        4.081 + 0.31 * d + 0.097 * v,
        5.186 + 0.382 * d + 0.11 * v,
      )
      const wave = sin(2.84 * a - 1.506 * d + 0.553 * v)
      const r =
        0.257 -
        0.175 * d * d +
        0.011 * wave +
        0.006 * driftX * (1 - d) +
        0.013 * d * d * sin(3.18 * a - 0.693 * v) +
        0.01 * (1 - d) * breath
      const angle =
        roll + v * (2.16 - 0.176 * d * d) + 0.073 * v * wave + 0.077 * d * d * sin(3.23 * a - 1.56 * v)
      const c = cos(angle),
        s = sin(angle)
      const spine = 0.662 - r + 0.015 * sin(t + 1.76 * v) + 0.018 * cos(2.55 * a - 3.39 * v) * rest
      const x = cx - spine * c * drape + 0.131 * v * (1 - drape)
      const y = cy + spine * s * drape + 0.149 * v * (1 - drape)
      const width = 0.35 - 0.233 * d
      const radius = width + (r - width) * drape
      // Stretch along the local tangent to keep a rounded, connected arc.
      const long = radius + (0.086 - 0.05 * d * d * d) * drape
      const h = sqrt(radius * radius * s * s + long * long * c * c)
      const shear = ((long * long - radius * radius) * s * c) / (h * h)
      lens(i, x, y, (radius * long) / h, h, radius, shear, 1.04 * radius * radius)
    }
    const shut = max(0.84 * nod, sleep, blink)
    lids(-0.103 * rest, 0.197 * nod, -0.14 * rest, -0.86 * rest)
    lookAt(
      values[0] + 0.03 * sleep,
      values[1] + 0.045 * sleep + 0.018 * breath * rest,
      -0.225 * rest - 0.194 * nod + 0.135 * wake + 0.088 * breath * sleep,
      (0.884 - 0.528 * yawn + 0.225 * wake) * (1 - 0.977 * shut),
      0.03 * rest,
      -0.048,
      0.33 * flick,
      0.28 * yawn - 0.45 * nod,
      0.32 * wake,
      0.5 * yawn,
    )
  }

  // A jolt lifts the mouth and eyes. When the heavy drop falls back,
  // inertia keeps the upper glass aloft for a second startled beat.
  function surprise(t, a) {
    const load = pulse(a, 0.127, 0.087)
    const leap = pulse(a, 0.393, 0.12)
    const impact = pulse(a, 0.762, 0.13)
    const lift = hold(a, 0.391, 0.746, 2.829, 3.658)
    const split = hold(a, 0.497, 0.816, 2.68, 3.189)
    const stretch = pulse(a, 0.761, 0.181)
    const second = pulse(a, 1.694, 0.155)
    const shake = pulse(a, 1.982, 0.154)
    const glance = hold(a, 1.781, 2.15, 2.75, 3.12)
    const catchIt = pulse(a, 3.291, 0.209)
    const splat = pulse(a, 3.707, 0.268)
    const relief = hold(a, 3.793, 4.174, 4.523, 5.192)
    const exhale = pulse(a, 4.629, 0.307)
    const current = sin(3.682 * a + 0.246 * cos(t))
    const tremor = 0.026 * pulse(a, 1.33, 0.46) * sin(17.1 * a)
    const tilt =
      0.048 * current -
      0.149 * leap +
      0.146 * stretch -
      0.276 * second +
      0.279 * shake +
      0.071 * glance -
      0.185 * catchIt
    const x =
      tremor +
      0.024 * sin(1.51 * t) -
      0.138 * leap +
      0.054 * stretch -
      0.019 * current * lift -
      0.042 * second +
      0.041 * shake +
      0.053 * catchIt -
      0.039 * exhale
    const y =
      0.016 * cos(1.367 * t) -
      0.133 * load +
      0.377 * leap -
      0.387 * lift -
      0.132 * split -
      0.038 * impact +
      0.068 * second -
      0.023 * shake -
      0.009 * glance -
      0.14 * splat +
      0.114 * relief -
      0.047 * exhale
    const w =
      1 -
      0.413 * lift +
      0.142 * load -
      0.12 * leap +
      0.115 * impact -
      0.069 * second +
      0.043 * shake +
      0.176 * splat +
      0.053 * exhale
    const h =
      1 -
      0.319 * lift -
      0.187 * load +
      0.135 * leap -
      0.076 * impact +
      0.062 * second -
      0.054 * shake -
      0.171 * splat +
      0.074 * relief
    lens(0, x, y, 0.414 * w, 0.371 * h, 0.341 * w, -0.124 * current, 0.119 * w * w)
    lens(
      1,
      x + 0.026 * current,
      y - 0.067 + 0.05 * lift,
      0.386 * w,
      0.314 * h,
      0.29 * w,
      -0.135 * current,
      0.121 * w * w,
    )
    lens(
      2,
      x - 0.041 * current,
      y - 0.16 + 0.149 * lift - 0.198 * leap,
      0.354 * w,
      0.257 * h,
      0.24 * w,
      0.08 * current,
      0.094 * w * w,
    )
    lens(
      3,
      x + 0.031 * current,
      y - 0.1 + 0.101 * lift - 0.181 * leap,
      0.287 * w,
      0.254 * h,
      0.195 * w,
      0.072 * current,
      0.087 * w * w,
    )
    // Liquid runs up the neck, sending a wider crest ahead of it.
    const plume = hold(a, 0.2, 0.682, 2.816, 3.49)
    const turn =
      plume *
      (-1.71 * tremor +
        0.105 +
        0.059 * current +
        0.119 * stretch -
        0.144 * second +
        0.088 * shake -
        0.239 * glance +
        0.228 * catchIt)
    const arch = 0.04 * glance + 0.085 * catchIt + 0.098 * splat
    for (let i = 0; i < 6; i++) {
      const f = i / 5
      const reach = hold(a, 0.16 + 0.062 * f, 0.573 + 0.092 * f, 2.844 + 0.113 * f, 3.359 + 0.152 * f)
      const wave = sin(6.25 * a - 3.15 * f + 0.11 * cos(t))
      const bx = x * (1 - 0.72 * reach) + turn * (f - 0.184) + 0.016 * wave + 0.087 * leap + arch * sin(f * PI)
      const by =
        0.031 -
        0.123 * splat +
        0.041 * relief +
        0.131 * leap +
        reach *
          (0.089 +
            0.439 * f +
            0.017 * wave +
            0.032 * stretch +
            0.064 * second -
            0.022 * shake -
            0.027 * glance * f -
            0.27 * (1 - split) * (1 - f))
      const size =
        0.173 +
        reach *
          (-0.067 + 0.107 * f + 0.017 * stretch * f + 0.01 * wave + 0.008 * second * f + 0.013 * glance * f)
      lens(
        i + 4,
        bx,
        by,
        size,
        size * (1.023 + 0.157 * (1 - f)),
        size * 1.047,
        0.963 * turn + arch * 2 * cos(f * PI),
        size * size * 1.046,
      )
    }
    const blink = max(
      pulse(a, 0.115, 0.064),
      pulse(a, 1.562, 0.067),
      pulse(a, 3.37, 0.096),
      pulse(a, 4.93, 0.079),
    )
    const open = 1 + 0.31 * hold(a, 0.182, 0.318, 1.02, 1.423) + 0.233 * lift - 0.226 * glance - 0.149 * catchIt
    lids(-0.237 * leap - 0.074 * lift + 0.128 * glance, 0.117 * turn, 0.24 * relief, 0.21 * relief)
    lookAt(
      x - 0.036 * leap,
      y + 0.022 + 0.031 * glance,
      tilt,
      open * (1 - 0.974 * blink),
      0.851 * relief,
      -0.038 * lift,
      -0.61 * leap + 0.177 * stretch + 0.419 * second - 0.231 * glance,
      0.913 * glance + 0.231 * second - 0.24 * leap,
      0.849 * leap + 0.911 * impact + 0.568 * second + 0.213 * relief,
      0.32 * stretch + 0.367 * splat,
    )
  }

  // Each slow tick feeds the lower pool. On the turn a single swollen
  // current wells up through the throat and carries the weight back.
  function wait(t, a) {
    const u = a % 6.4
    const form = ramp(a, 0.073, 0.64)
    const wave = sin(1.916 * t + 0.36 * sin(1.247 * t))
    const eddy = sin(3.09 * t + 0.5)
    const pour = hold(u, 0.16, 4.023, 4.39, 6.21)
    const roll = hold(u, 4.21, 4.85, 5.45, 6.14)
    const gulp = pulse(u, 5.161, 0.29)
    const first = pulse(u, 1.301, 0.212)
    const second = pulse(u, 2.581, 0.249)
    const third = pulse(u, 3.861, 0.29)
    const tick = first + 0.81 * second + 1.1 * third
    const sway = 0.102 * wave + 0.19 * roll + 0.104 * tick
    const lower = 0.851 + 0.313 * pour - 0.096 * gulp + 0.085 * tick
    const upper = 1.149 - 0.406 * pour + 0.069 * roll + 0.042 * eddy
    const x = 0.028 * wave - 0.041 * roll + 0.028 * eddy
    const y = -0.082 - 0.351 * form - 0.042 * tick + 0.056 * gulp - 0.019 * eddy
    const bx = 0.049 * eddy + 0.077 * wave + 0.049 * roll
    const by = 0.126 + 0.327 * form + 0.028 * wave - 0.044 * tick + 0.038 * gulp
    const neck = (x + bx) * 0.5
    lens(0, x, y, 0.327 * lower, 0.266 + 0.039 * pour, 0.27, -0.133 * wave, 0.087)
    lens(1, x - 0.02 * wave, y - 0.113, 0.374 * lower, 0.187, 0.163, -0.186 * wave, 0.051)
    for (let i = 0; i < 2; i++) {
      const side = 2 * i - 1
      lens(
        2 + i,
        x + side * 0.235 * lower,
        y - 0.087 + side * (0.043 * wave + 0.028 * tick),
        0.201 * lower,
        0.171 + 0.024 * side * eddy,
        0.165,
        -side * 0.359,
        0.049,
      )
      lens(
        7 + i,
        bx + side * 0.235 * upper,
        by + 0.088 + side * (0.047 * wave - 0.03 * tick),
        0.203 * upper,
        0.174 - 0.022 * side * eddy,
        0.165,
        side * 0.344,
        0.047,
      )
    }
    lens(4, x + 0.008 * wave, y + 0.142, 0.167 * lower, 0.178, 0.152, -0.24 * sway, 0.045)
    lens(5, bx - 0.021 * eddy, by - 0.146, 0.161 * upper, 0.167, 0.144, sway, 0.044)
    lens(6, bx, by, 0.323 * upper, 0.265, 0.231, 0.152 * wave, 0.089)
    lens(9, bx, by + 0.115, 0.369 * upper, 0.193, 0.153, 0.17 * wave, 0.052)
    lens(10, neck, 0, 0.068 + 0.014 * roll, 0.294, 0.078, 0.06 * wave + 0.11 * roll, 0.009)
    for (let i = 0; i < 3; i++) {
      const f = (u - 0.478 - i * 1.28) / 0.814
      const amount = hold(f, -0.172, 0.156, 0.863, 1.136)
      const r = (0.197 - 0.008 * i) * amount
      lens(
        13 + i,
        neck + (0.065 - 0.052 * i) * sin(f * PI),
        0.374 - 0.751 * unit(f),
        r * 1.023,
        r * 0.908,
        max(0.009, r),
        0.16 * wave,
        r * r * 0.705,
      )
    }
    const rise = ramp(u, 4.46, 5.836)
    const swell = hold(u, 4.349, 4.799, 5.617, 6.17)
    const r = 0.254 * swell
    lens(
      16,
      neck - 0.067 * sin(rise * PI),
      -0.402 + 0.827 * rise,
      r,
      r * 0.92,
      max(0.009, r),
      0.211 * eddy,
      r * r * 0.95,
    )
    const follow =
      hold(u, 0.449, 0.658, 0.931, 1.29) + hold(u, 1.729, 1.941, 2.24, 2.61) + hold(u, 3.01, 3.23, 3.485, 3.83)
    const check = hold(u, 4.76, 5.27, 5.751, 6.18)
    const blink = max(pulse(u, 1.367, 0.073), pulse(u, 3.978, 0.061), pulse(u, 5.938, 0.095))
    const rest = hold(u, 2.704, 3.002, 3.329, 3.56)
    const tilt = -0.117 * wave - 0.142 * follow + 0.211 * check + 0.055 * tick + 0.104 * rest
    lids(0.049 * follow, 0.084 * wave, -0.061 * tick, 0.27 * check)
    lookAt(
      x + 0.013 * eddy,
      y + 0.013 + 0.019 * follow,
      tilt,
      (0.937 + 0.116 * follow + 0.093 * check - 0.077 * tick - 0.162 * rest) * (1 - 0.97 * blink),
      0.114 * check,
      0.016 * tick,
      0.17 * wave - 0.193 * check + 0.622 * rest,
      0.926 * follow + 0.889 * check - 0.26 * tick - 0.44 * rest,
      0.24 * tick + 0.36 * gulp,
      0.141 * tick + 0.411 * gulp,
    )
  }

  function prepare(which, t, age, beat, mode, dir, lean, met, voice) {
    values.fill(0)
    spans.fill(0)
    gaze[14] = gaze[15] = 0
    switch (which) {
      case 'pearl':
        perform({ lens, lookAt, lids }, t, age)
        break
      case 'joy':
        joy(t, age)
        break
      case 'sad':
        sad(t, age)
        break
      case 'frustrated':
        frustrated(t, age)
        break
      case 'waiting':
        wait(t, age)
        break
      case 'listening':
        listen(t, age, lean, voice)
        break
      case 'thinking':
        think(t, age)
        break
      case 'working':
        work(t, age)
        break
      case 'love':
        heart(t, age)
        break
      case 'highFive':
        palm(t, age, met)
        break
      case 'curious':
        curious(t, age)
        break
      case 'drowsy':
        moon(t, age)
        break
      case 'startled':
        surprise(t, age)
        break
      default:
        drift(beat, mode, t, dir)
    }
  }
  return { values, gaze, lens, prepare, spans }
}
