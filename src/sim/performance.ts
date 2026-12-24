// @ts-nocheck — procedural choreography math for the pearl performance.
export interface PerformRig {
  lens(i: number, x: number, y: number, w: number, h: number, z: number, shear?: number, soft?: number): void;
  lookAt(x: number, y: number, tilt: number, open: number, smile: number, brow: number, tx: number, ty: number, flash?: number, heat?: number): void;
  lids(slope: number, offset: number, level: number, curve: number): void;
}
// One sustained take. The gaze finds the pearl before the crest reaches.
// Each attempt leaves a poorer balance, until the whole pool sweeps under it.
export const length = 11.84
const { sin, cos, abs, exp, sqrt, min, max, hypot } = Math
const ease = (x) => ((x = min(1, max(0, x))), x * x * (3 - 2 * x))
const mix = (x, y, k) => x + (y - x) * k

// Nonuniform Hermite keys, each with optional x,y velocity in stage units/s.
// The pearl glides through waypoints but really stops before it falls.
function path(keys) {
  for (let i = 0; i < keys.length; i++) {
    const p = keys[max(0, i - 1)],
      n = keys[min(i + 1, keys.length - 1)],
      k = keys[i]
    k[3] ??= (n[1] - p[1]) / (n[0] - p[0])
    k[4] ??= (n[2] - p[2]) / (n[0] - p[0])
  }
  return (time) => {
    let i = 0
    while (i < keys.length - 2 && keys[i + 1][0] < time) i++
    const a = keys[i],
      b = keys[i + 1],
      d = b[0] - a[0],
      v = min(1, max(0, (time - a[0]) / d)),
      u = 1 - v
    const value = (j) => mix(a[j], b[j], v * v * (3 - 2 * v)) + u * v * d * (u * a[j + 2] - v * b[j + 2])
    return [value(1), value(2)]
  }
}

const pearl = path([
  [0, 0.19, -0.24],
  [0.38, 0.334, 0.007],
  [0.712, 0.427, 0.263],
  [0.966, 0.527, 0.487],
  [1.391, 0.57, 0.579, 0.032, 0],
  [1.99, 0.569, 0.536, -0.055, 0],
  [2.229, 0.615, 0.615, 0.075, 0.167],
  [2.47, 0.725, 0.747, 0.208, 0.73],
  [2.81, 0.328, 0.773, -1.717, 0.086],
  [3.22, -0.373, 0.647, -1.042, -0.302],
  [3.63, -0.554, 0.523, -0.066, -0.134],
  [3.95, -0.56, 0.509, 0, 0.03],
  [4.117, -0.556, 0.528, 0.046, 0.315],
  [4.382, -0.438, 0.812, 1.249, 0.096],
  [4.792, 0.308, 0.736, 1.31, -0.116],
  [5.21, 0.591, 0.715, 0.115, -0.03],
  [5.827, 0.546, 0.736, -0.069, 0],
  [6.302, 0.513, 0.699, -0.057, -0.022],
  [6.55, 0.491, 0.674, -0.126, -0.325],
  [6.88, 0.408, 0.265, -0.221, -2.17],
  [7.086, 0.417, -0.127, 0.07, -0.58],
  [7.35, 0.458, 0.112, 0.065, 0.023],
  [7.66, 0.457, -0.012, -0.023, 0.064],
  [8.163, 0.46, 0.019, 0, 0],
  [8.716, 0.423, 0.077],
  [9.336, 0.324, 0.276, -0.08, 0.114],
  [9.871, 0.311, 0.308, 0.019, 0.024],
  [10.394, 0.22, 0.277],
  [10.713, 0.118, 0.097],
  [11.073, 0.172, -0.123],
  [11.607, 0.304, -0.236],
  [length, 0.306, -0.249],
])
const facePath = path([
  [0, -0.028, -0.014],
  [0.5, -0.109, -0.086],
  [0.832, -0.145, 0.001],
  [1.109, -0.211, 0.058],
  [1.383, -0.162, 0.056],
  [1.834, 0.03, 0.068],
  [2.267, 0.171, 0.121],
  [2.47, 0.24, 0.15],
  [2.823, 0.193, 0.059],
  [3.092, 0.15, 0.018],
  [3.389, -0.031, -0.029],
  [3.71, -0.067, -0.081],
  [3.958, 0.06, -0.214, 0, 0.183],
  [4.248, -0.186, 0.081, -0.821, 0.97],
  [4.456, -0.244, 0.146, 0, 0],
  [4.821, -0.321, 0.109],
  [5.21, -0.304, -0.016],
  [5.641, -0.253, -0.165, 0, 0],
  [5.838, -0.226, -0.136],
  [6.093, -0.211, 0.077],
  [6.321, -0.261, 0.132],
  [6.565, -0.323, 0.027],
  [6.881, -0.253, -0.196],
  [7.17, -0.077, -0.329, 0.18, 0],
  [7.49, -0.109, -0.217],
  [7.78, -0.136, -0.234],
  [8.204, -0.093, -0.231],
  [8.579, -0.072, -0.193],
  [9.143, -0.202, 0.027],
  [9.513, -0.265, 0.16, 0, 0],
  [9.838, -0.241, 0.165],
  [10.187, -0.178, 0.115],
  [10.59, -0.096, 0.072],
  [11.075, 0.011, -0.038],
  [11.474, 0.068, 0.03],
  [length, 0.041, -0.005],
])
const footPath = path([
  [0, 0.057, -0.302],
  [0.68, 0.098, -0.347],
  [1.029, 0.047, -0.409],
  [1.56, -0.102, -0.37],
  [2.257, -0.134, -0.27],
  [2.741, -0.021, -0.329],
  [3.232, 0.165, -0.36],
  [3.831, 0.102, -0.407],
  [4.141, 0.054, -0.437],
  [4.63, 0.004, -0.243],
  [5.095, -0.041, -0.32],
  [5.712, 0.127, -0.352],
  [6.371, -0.045, -0.411],
  [6.631, -0.224, -0.432],
  [7.216, 0.106, -0.564],
  [7.553, 0.184, -0.462],
  [7.873, 0.129, -0.517],
  [8.682, 0.049, -0.455],
  [9.324, -0.049, -0.324],
  [9.824, -0.097, -0.379],
  [10.571, -0.063, -0.334],
  [11.116, 0.07, -0.378],
  [length, 0.088, -0.328],
])
const tiltPath = path([
  [0, 0.113, 0.88],
  [0.48, 0.126, 0.86],
  [0.89, -0.105, 1.14],
  [1.212, 0.179, 1.18],
  [1.69, -0.221, 0.901],
  [2.228, -0.396, 1.038],
  [2.519, -0.483, 1.22],
  [2.94, -0.279, 0.994],
  [3.284, 0.324, 1.18],
  [3.691, 0.245, 0.716],
  [3.956, 0.129, 0.53],
  [4.378, 0.452, 1.07],
  [4.683, 0.323, 1.21],
  [5.102, -0.03, 0.935],
  [5.677, -0.307, 0.632],
  [6.083, -0.266, 1.31],
  [6.491, 0.096, 1.264],
  [6.898, -0.138, 1.158],
  [7.199, -0.234, 0.177],
  [7.89, -0.151, 0.18],
  [8.22, -0.102, 0.51],
  [8.64, -0.274, 1.09],
  [9.159, -0.321, 1.16],
  [9.527, -0.166, 0.962],
  [9.821, 0.062, 1.08],
  [10.396, -0.272, 0.77],
  [10.789, -0.318, 0.65],
  [11.339, -0.019, 1.075],
  [length, 0.074, 1],
])
export function perform({ lens, lookAt, lids }: PerformRig, t: number, a: number): void {
  const gate = (l, m, n, r) => ease((a - l) / (m - l)) * ease((a - r) / (n - r))
  const beat = (x, d) => exp(-(((a - x) / d) ** 2))
  const first = gate(1.25, 2.361, 2.434, 2.996),
    second = gate(3.953, 4.317, 4.464, 5.16)
  const plan = gate(3.311, 3.643, 3.886, 4.197)
  const miss = gate(4.672, 5.414, 5.764, 6.004)
  const alarm = gate(5.822, 6.098, 6.414, 6.871)
  const cup = gate(6.502, 6.974, 10.132, 11.341)
  const swoop = gate(6.533, 7.155, 7.353, 8.97)
  const impact = beat(7.095, 0.129),
    rebound = beat(7.39, 0.18)
  const cradle = gate(8.37, 9.623, 10.479, 11.207)
  const embrace = gate(9.963, 10.657, 10.936, 11.687)
  const slip = beat(10.876, 0.225)
  const rise = first + 0.9 * second
  const hush = gate(7.385, 7.618, 8.142, 8.462)
  // Keep the contact points in take time. Independent convection in the heel
  // and the exposed edge of the cup continues through every attention change.
  const low = sin(1.58 * a + 1.76),
    roll = cos(1.227 * a + 1.08)
  const drift = sin(1.985 * a + 2.67),
    wave = sin(2.85 * a - 0.023)
  const [x, y] = pearl(a),
    [u, v] = facePath(a),
    [f, g] = footPath(a)
  const avoid = gate(6.78, 7.143, 9.972, 10.596)
  const hx = u + 0.021 * roll - 0.11 * avoid,
    hy = v + 0.021 * low
  const px = f + 0.054 * low + 0.013 * sin(t * 1.7),
    py = g + 0.024 * drift + 0.014 * cos(t * 1.96)
  // A vertical ribbon of glass unspools from the heel. Keep its cool tail
  // moving through the holds. The face always leads the turn.
  const stretch = second + 0.463 * alarm,
    squish = plan + 0.87 * swoop + 0.56 * miss
  const shear = 0.183 * roll + 0.33 * (hx - px) - 0.191 * first + 0.221 * second
  lens(
    0,
    hx,
    hy,
    0.389 - 0.046 * stretch + 0.038 * squish - 0.03 * cup,
    0.355 - 0.034 * squish + 0.059 * stretch - 0.048 * cup,
    0.356 - 0.026 * cup,
    shear,
    0.161,
  )
  lens(
    1,
    0.49 * hx + 0.51 * px,
    (hy + py) * 0.5,
    0.346 - 0.079 * stretch + 0.066 * squish,
    0.346 + 0.073 * stretch - 0.046 * swoop,
    0.326 - 0.04 * cup,
    0.94 * (hx - px),
    0.146,
  )
  lens(
    2,
    px,
    py,
    0.367 - 0.063 * rise + 0.055 * plan - 0.039 * cup,
    0.254 + 0.029 * low - 0.051 * swoop,
    0.265,
    0.133 * drift,
    0.126,
  )
  lens(
    3,
    px + 0.169 * drift + 0.202 * second - 0.094 * swoop,
    py - 0.114 - 0.05 * roll + 0.088 * swoop,
    0.243 - 0.038 * stretch,
    0.18 + 0.038 * roll,
    0.187,
    0.25 * low,
    0.079,
  )

  lens(
    17,
    px + 0.184 + 0.086 * roll + 0.052 * plan - 0.049 * avoid,
    py + 0.07 + 0.057 * low - 0.06 * avoid,
    0.208,
    0.183,
    0.18,
    -0.31 * drift,
    0.072,
  )
  // Tide moving up each cheek. After the second miss one side droops.
  lens(
    8,
    hx - 0.223 - 0.063 * miss,
    hy - 0.081 + 0.069 * drift - 0.096 * miss,
    0.172,
    0.19 + 0.049 * roll,
    0.166,
    -0.167 + 0.23 * low,
    0.068,
  )
  lens(
    9,
    hx + 0.207 - 0.155 * cup,
    hy - 0.105 + 0.062 * low + 0.042 * rise,
    0.195 - 0.105 * cup,
    0.206 + 0.036 * drift,
    0.169 - 0.024 * cup,
    0.37 * roll,
    0.068,
  )
  const sx = hx + 0.105 * roll + 0.064 * first - 0.089 * second
  lens(
    4,
    sx,
    hy + 0.152 + 0.042 * low + 0.041 * alarm - 0.058 * cup,
    0.224,
    0.235 + 0.036 * roll - 0.06 * cup,
    0.202,
    0.135 * drift,
    0.087,
  )

  // A small touch, then an all-in lunge. The tip continues after
  // the brow stops and curls under its own weight on the way down.
  const poke = gate(1.608, 2.301, 2.507, 2.966)
  const lunge = gate(3.998, 4.356, 4.538, 5.272)
  const sag = beat(4.98, 0.293)
  const birth = gate(0.04, 0.467, 0.596, 0.961)
  const tx = hx + 0.223 * birth + 0.289 * poke - 0.203 * lunge - 0.145 * sag + 0.14 * drift * (1 - poke - lunge)
  const ty = hy + 0.139 + 0.074 * birth + 0.149 * poke + 0.144 * lunge - 0.345 * sag
  const hand = poke + lunge
  lens(
    5,
    mix(sx, tx, 0.65),
    mix(hy + 0.037, ty, 0.63),
    0.192 - 0.077 * hand,
    0.204,
    0.16 - 0.019 * hand,
    0.48 * poke - 0.251 * lunge,
    0.062,
  )
  lens(
    6,
    tx,
    ty,
    0.151 - 0.042 * hand + 0.021 * roll,
    0.182 - 0.061 * hand + 0.023 * wave,
    0.152 - 0.034 * hand,
    0.22 * roll,
    0.042,
  )

  // The next reach comes from below. Curl the open rim up around the
  // descending pearl, spill the impact into the heel and lift it gently.
  const cx = mix(px + 0.086, 0.465 - 0.142 * cradle - 0.136 * embrace + 0.007 * drift, cup)
  const cy = mix(
    py + 0.091,
    -0.269 - 0.049 * impact - 0.006 * rebound + 0.291 * cradle - 0.049 * embrace + 0.009 * low,
    cup,
  )
  const wrap = gate(7.083, 7.823, 10.021, 10.69)
  const bend = 0.179 + 0.073 * cup + 0.044 * impact + 0.015 * wrap - 0.082 * embrace
  const lipY =
    cy +
    0.131 +
    0.12 * wrap +
    0.087 * cradle +
    0.039 * embrace +
    0.047 * wave -
    0.042 * impact +
    0.022 * sin(2.31 * t)
  const lipX = cx + bend + 0.032 * roll
  lens(
    7,
    mix(px, cx, 0.341),
    mix(py, cy, 0.413),
    0.181,
    0.199 + 0.016 * wave,
    0.17,
    0.16 * low + 0.374 * cup,
    0.06,
  )
  const supportX = mix(cx, x, avoid)
  const supportY = mix(cy, y - 0.208 - 0.005 * wave, gate(7.38, 7.597, 10.31, 10.723))
  const undertow = gate(6.344, 7.245, 9.84, 11.233)
  lens(
    10,
    mix(px - 0.216 - 0.113 * rise, supportX - 0.154, undertow),
    mix(py + 0.074 + 0.132 * roll, supportY - 0.195, undertow),
    0.224 - 0.045 * undertow,
    0.207 + 0.037 * drift,
    0.192 - 0.035 * undertow,
    0.27 * roll + 0.84 * undertow,
    0.083 - 0.03 * undertow,
  )
  lens(
    15,
    supportX,
    supportY,
    0.243 + 0.041 * impact,
    0.139 - 0.023 * cup,
    0.134,
    0.053 * low,
    0.016 + 0.026 * embrace - 0.006 * wrap,
  )
  lens(14, mix(supportX, lipX, 0.785), mix(supportY, lipY, 0.357), 0.108, 0.155, 0.106, 0.406 * cup, 0.018)
  lens(
    16,
    lipX,
    lipY,
    0.144 - 0.053 * cup,
    0.155 - 0.041 * cup,
    0.13 - 0.038 * cup,
    -0.27 * wrap + 0.18 * low,
    0.014,
  )

  // A pearl elongates at separation, flattens with the catch, then
  // swells and disappears into the cheek. Its volume is never switched off.
  const pressure = beat(0.812, 0.186) + 0.731 * beat(6.893, 0.119) - 1.21 * impact + 0.56 * rebound
  const r = 0.115 + 0.027 * birth + 0.029 * slip + 0.004 * drift
  const strain = 1 + 0.208 * pressure + 0.047 * wave
  lens(13, x, y, r / sqrt(strain), r * strain, r, 0.063 * low, 0.006 + 0.062 * gate(9.95, 10.49, 11.344, length))

  const [tilt, open] = tiltPath(a)
  // A failed chase. A look away. A glance to check the landing. Then share.
  const search =
    gate(0.61, 0.783, 4.962, 5.391) + gate(5.729, 5.86, 9.481, 9.646) + 0.79 * gate(9.94, 10.075, 10.517, 10.964)
  const check = gate(5.041, 5.263, 5.692, 5.828)
  const react = gate(6.532, 6.67, 6.858, 7.079)
  const lag = gate(2.472, 2.703, 2.886, 3.064) - gate(4.327, 4.488, 4.692, 4.94)
  const dx = x - hx + 0.587 * lag - 0.13 * react,
    dy = y - hy - 0.473 * react
  const distance = max(0.31, hypot(dx, dy))
  const gx = (search * dx) / distance - 0.29 * check,
    gy = (search * dy) / distance - 0.67 * check
  const curl = tilt + 0.034 * low
  const wince = gate(6.839, 6.971, 7.921, 8.211)
  const blink = max(
    beat(0.634, 0.083),
    beat(3.034, 0.072),
    beat(4.898, 0.099),
    beat(5.792, 0.069),
    wince,
    beat(8.433, 0.086),
    beat(9.573, 0.078),
  )
  const relief = gate(10.023, 10.286, 10.941, 11.442)
  const playful = gate(1.237, 1.531, 1.822, 2.049),
    peek = gate(7.981, 8.128, 8.316, 8.476)
  lookAt(
    hx + 0.092 * gx,
    hy + 0.089 * gy - 0.022 * wince,
    curl,
    open * (1 - 0.982 * blink),
    relief + 0.39 * beat(9.776, 0.17),
    -0.122 * (miss + alarm) - 0.143 * wrap + 0.101 * plan,
    gx * cos(curl) + gy * sin(curl),
    gy * cos(curl) - gx * sin(curl),
    0.511 * birth + 0.477 * rise + 0.76 * impact + 0.444 * rebound + 0.73 * slip,
    0.491 * hand - 0.41 * miss + 0.48 * cradle + 0.42 * embrace,
  )
  lids(
    -0.28 * playful + 0.41 * plan - 0.612 * miss - 0.481 * wrap - 0.401 * alarm,
    0.234 * playful - 0.143 * plan + 0.423 * peek + 0.04 * wave * (1 - hush),
    -0.472 * miss - 0.41 * wrap + 0.568 * relief,
    0.86 * relief - 0.44 * miss - 0.38 * wince,
  )
}
