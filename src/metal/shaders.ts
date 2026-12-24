// Complete Metal Shading Language (MSL) shader library for Glim characters + native HUD.
// Character-only procedural implicit-surface optical shader with artistic Micro-LOD,
// plus rounded UI boxes, anti-aliased vector strokes, and CoreText R8Unorm glyph text.
export const GLASS_MSL_SHADERS = `
#include <metal_stdlib>
using namespace metal;

// ============================================================================
// 1. Glim Character Implicit Surface & Optical Shader (with Micro-LOD)
// ============================================================================

struct Agent {
  float4 rect;
  float4 tint;
  float4 fire;
  float4 center;
  float4 eyes;
  float4 face;
  float4 lids;
  float4 dye;
  float4 light;
  float4 mouth;
  float4 stage;
  float4 spare;
  float4 nodes[20];
  float4 profile[20];
};

struct GlassVarying {
  float4 pos [[position]];
  float2 uv;
  uint id [[flat]];
  float2 axis [[flat]];
};

inline float sq(float x) { return x * x; }
inline float bell(float x) { return exp(-x * x); }

inline float spot(float3 r, float3 dir, float3 scale) {
  float3 d = (r - normalize(dir)) * scale;
  return exp(-dot(d, d));
}

inline float3 srgb(float3 lin) {
  float3 c = max(lin, float3(0.0f));
  float3 hi = 1.055f * pow(c, float3(1.0f / 2.4f)) - float3(0.055f);
  float3 lo = 12.92f * c;
  return select(hi, lo, c <= float3(0.0031308f));
}

inline float3 printLight(float3 x) {
  float3 d = max(float3(0.0f), x - float3(0.46f));
  return min(x, float3(0.46f)) + 0.54f * d / (float3(0.54f) + d);
}

inline float pixelGrain(float2 q) {
  return fract(52.9829189f * fract(dot(q, float2(0.06711056f, 0.00583715f)))) - 0.5f;
}

// Carry height squared and its negative half-gradient together. This is the
// same smooth union as the volume integral in body.ts, with artistic Micro-LOD
// lobe thickening at small icon sizes so silhouettes stay readable.
float4 glassSurface(device const Agent &ag, float2 p, float micro) {
  float3 h = float3(-2.0f, 0.0f, 0.0f);
  float4 flow = float4(0.0f);
  float posPull = 1.0f - 0.06f * micro;
  float heightBoost = 1.0f + 0.14f * micro;
  float shoulderBoost = 1.0f + 0.22f * micro;
  for (uint i = 0u; i < 20u; i++) {
    float4 a = ag.nodes[i];
    float4 b = ag.profile[i];
    float2 nc = a.xy * posPull;
    float bx = b.x > 0.002f ? b.x * heightBoost : b.x;
    float bz = b.x > 0.002f ? b.z * shoulderBoost : b.z;
    float dy = p.y - nc.y;
    float halfSpan = max(0.0f, b.w);
    // Project onto the moving finger axis so tips stay round during a splay.
    float dx = p.x - nc.x - b.y * dy;
    float along = smoothstep(0.0f, 0.043f, halfSpan) * b.y / (1.0f + b.y * b.y);
    float v = dy + along * dx;
    float2 q = float2(dx, v - clamp(v, -halfSpan, halfSpan));
    float2 g = q * a.zw;
    float z = bx - dot(q, g) + min(0.0f, b.w);
    g.x += along * g.y;
    float pressure = exp2(23.0f * (z - 0.46f * bx)) * smoothstep(0.0002f, 0.012f, bx);
    float2 slope = float2(g.x, g.y - b.y * g.x);
    flow += pressure * float4(1.0f, slope, dot(slope, slope));
    // Integrating smoothstep gives the quartic correction below.
    // Its slope and curvature match at either end of the join.
    float u = saturate(0.5f + 0.5f * (z - h.x) / bz);
    float f = u * (1.0f - u);
    float t = u * u * (3.0f - 2.0f * u);
    h = mix(h, float3(z, slope), t);
    h.x += 3.0f * bz * f * f;
  }
  float2 g = flow.yz / max(0.0005f, flow.x);
  float2 wide = g * 1.18f;
  float2 delta = h.yz - wide;
  // Reduce the specular peak where two opposing faces fold into each other.
  float variance = max(0.0f, flow.w / max(0.0005f, flow.x) - dot(g, g));
  float fold = variance / (0.006f + dot(g, g));
  float stress = dot(delta, delta) / (dot(h.yz, h.yz) + 0.011f);
  float weight = 0.97f * max(0.0f, h.x) / (max(0.0f, h.x) + 0.00228f);
  return float4(h.x, mix(h.yz, wide, weight), max(smoothstep(0.07f, 0.41f, stress), smoothstep(1.22f, 3.44f, fold)));
}

// Broaden the narrow strip lights to keep them visible between texels.
float3 compactStudio(float3 r, float micro) {
  float silk = spot(r, float3(-0.56f, 0.84f, 0.23f), mix(float3(4.5f, 6.0f, 8.0f), float3(2.8f, 3.6f, 4.4f), micro));
  float rim = spot(r, float3(-0.91f, 0.55f, -0.39f), mix(float3(4.0f, 8.0f, 3.0f), float3(2.8f, 4.8f, 2.4f), micro));
  float sky = spot(r, float3(0.31f, 0.93f, -0.49f), float3(2.0f, 6.0f, 5.0f));
  float soft = spot(r, float3(-0.62f, 0.75f, 0.32f), mix(float3(2.3f, 3.6f, 2.2f), float3(1.6f, 2.4f, 1.6f), micro));
  float edge = spot(r, float3(0.9f, 0.31f, -0.71f), float3(6.0f, 1.7f, 6.0f));
  float kick = spot(r, float3(-0.91f, 0.02f, -1.08f), float3(5.0f, 1.9f, 5.0f));
  return float3(0.09f, 0.11f, 0.21f) * (0.72f + 0.53f * r.y)
    + float3(1.0f, 0.95f, 0.89f) * (mix(42.0f, 28.0f, micro) * silk + mix(26.0f, 18.0f, micro) * rim)
    + float3(0.74f, 0.89f, 1.0f) * (mix(3.1f, 5.4f, micro) * soft + 13.0f * sky)
    + float3(0.23f, 0.83f, 1.0f) * 19.0f * edge
    + float3(1.0f, 0.381f, 0.163f) * 19.0f * kick;
}

float3 compactExpression(device const Agent &ag, float3 col, float2 at, float px, float micro) {
  float4 eyes = ag.eyes;
  float4 face = ag.face;
  float4 lids = ag.lids;
  float4 mouth = ag.mouth;
  float aa = mix(0.55f, 0.62f, micro) * px;
  float side = at.x > 0.0f ? 1.0f : -1.0f;
  float happy = smoothstep(0.24f, 0.88f, eyes.w);
  float asym = side * lids.y;
  float aperture = clamp(eyes.z + asym * smoothstep(0.05f, 0.51f, eyes.z), 0.0f, 1.34f);
  float wide = smoothstep(0.96f, 1.33f, aperture);
  float awake = smoothstep(0.07f, 0.335f, aperture) * (1.0f - happy);
  float angle = side * (face.y + 0.035f);
  float c = cos(angle);
  float s = sin(angle);
  // Artistic icon-scale proportion hinting: bigger, wider-set eyes & clearer mouth below 48pt.
  float eyeScale = 1.0f + 0.44f * micro;
  float eyeOffsetX = 0.151f + 0.005f * wide + 0.038f * micro;
  float eyeOffsetY = 0.005f + 0.034f * asym + 0.016f * micro;
  float2 p = (at - float2(side * eyeOffsetX, eyeOffsetY)) / eyeScale;
  float2 q = float2x2(float2(c, -s), float2(s, c)) * p * (float2(1.0f) + float2(0.162f, 0.066f) * side * face.z) / 1.11f
    - float2(0.017f, 0.009f) * face.zw;
  float w = 0.087f + 0.013f * wide;
  float2 uv = q / float2(w, 0.106f + 0.021f * wide);
  float x = clamp(uv.x, -1.2f, 1.2f);
  float mid = lids.z * (1.0f - min(1.0f, aperture)) * 0.094f;
  float a = max(0.008f, aperture * 0.109f);
  float upper = mid + a + side * lids.x * q.x * 0.85f + 0.013f * (1.0f - x * x);
  float lower = mid - a + 0.031f * max(0.0f, mouth.x - 0.24f) * (1.0f - 0.58f * x * x)
    + (0.018f * lids.w - 0.008f * (1.0f - abs(lids.z))) * (1.0f - x * x);
  float lens = (length(uv) - 1.0f) * w;
  float opening = max(q.y - upper, lower - q.y);
  float cut = max(lens, opening) + 0.25f * sq(max(0.0f, 0.053f - abs(lens - opening))) / 0.053f;
  float crest = mix(mid, 0.006f, happy) + mix(0.86f * lids.w, 1.0f, happy) * (0.021f - 0.052f * x * x);
  float shut = length(float2(max(abs(q.x) - 0.058f, 0.0f), q.y - crest)) - max(0.019f + 0.008f * happy, 0.48f * px / eyeScale);
  float d = mix(shut, cut, awake) * eyeScale;
  float2 glint = uv - float2(-0.26f, 0.31f) - 0.22f * face.zw;
  float shine = (1.0f - smoothstep(0.03f, mix(0.52f, 0.68f, micro), length(glint))) * awake * smoothstep(0.35f, 0.78f, aperture);
  float3 ink = float3(0.001f, 0.002f, 0.01f) + float3(0.95f, 0.98f, 1.0f) * shine * mix(0.68f, 0.96f, micro);
  float3 color = col * (1.0f - mix(0.23f, 0.14f, micro) * bell((d - 0.006f) / 0.032f));
  color = mix(color, ink, 1.0f - smoothstep(-aa, aa, d));

  // Expressive, readable mouth even at 20-36pt icon scale.
  float2 lip = at - float2(0.032f * face.z + 0.012f * mouth.z, -0.163f - 0.028f * micro + 0.014f * face.w);
  float width = max(0.036f, 0.097f * mouth.w) * (1.0f + 0.30f * micro);
  float u = clamp(lip.x / width, -1.0f, 1.0f);
  float curve = mouth.x * (0.023f + 0.026f * mouth.w) * (1.0f + 0.38f * micro) * (u * u - 0.46f) + 0.012f * mouth.z * u;
  float y = lip.y - curve + 0.02f * mouth.y;
  float thick = max(0.011f + 0.011f * micro, mix(0.46f, 0.56f, micro) * px);
  float line = length(float2(max(0.0f, abs(lip.x) - width + thick), y)) - thick;
  float height = thick + (0.036f + 0.016f * micro) * mouth.y;
  float oval = (length(float2(lip.x / width, y / height)) - 1.0f) * height;
  float sd = mix(line, oval, smoothstep(0.01f, 0.33f, mouth.y));
  float3 tongue = float3(0.46f, 0.049f, 0.094f) * smoothstep(0.32f, 0.71f, mouth.y) * smoothstep(0.0f, 0.04f, -y);
  return mix(color, float3(0.003f, 0.005f, 0.018f) + tongue, 1.0f - smoothstep(-aa, aa, sd));
}

// Rectangular softboxes projected onto each light's tangent plane.
float card(float3 r, float3 aim, float2 extent, float roll, float penumbra) {
  float3 d = normalize(aim);
  float3 h = normalize(cross(float3(0.0f, 1.0f, 0.0f), d));
  float3 v = cross(d, h);
  float z = dot(r, d);
  float2 uv = float2(dot(r, h), dot(r, v)) / max(0.1f, z);
  float c = cos(roll);
  float s = sin(roll);
  float2 q = abs(float2x2(float2(c, s), float2(-s, c)) * uv) - extent;
  float sd = length(max(q, float2(0.0f))) + min(0.0f, max(q.x, q.y));
  return smoothstep(0.07f, 0.27f, z) * (1.0f - smoothstep(-penumbra, penumbra, sd));
}

float3 studio(float3 r) {
  float key = card(r, float3(-0.56f, 0.84f, 0.23f), float2(0.226f, 0.052f), -0.29f, 0.099f);
  float rim = card(r, float3(-0.91f, 0.55f, -0.39f), float2(0.384f, 0.034f), 0.133f, 0.058f);
  float sky = card(r, float3(0.31f, 0.93f, -0.49f), float2(0.52f, 0.073f), 0.197f, 0.121f);
  float soft = spot(r, float3(-0.62f, 0.75f, 0.32f), float3(2.3f, 3.6f, 2.2f));
  float pin = spot(r, float3(-0.72f, 0.6f, 0.336f), float3(17.0f, 18.0f, 15.0f));
  float edge = card(r, float3(0.9f, 0.31f, -0.71f), float2(0.062f, 0.656f), 0.131f, 0.078f);
  float kick = card(r, float3(-0.91f, 0.02f, -1.08f), float2(0.101f, 0.543f), -0.21f, 0.1f);
  return float3(0.09f, 0.11f, 0.21f) * (0.72f + 0.53f * r.y)
    + float3(1.0f, 0.95f, 0.89f) * (39.0f * key + 47.0f * rim + 84.0f * pin)
    + float3(0.74f, 0.89f, 1.0f) * (3.1f * soft + 16.0f * sky)
    + float3(0.23f, 0.83f, 1.0f) * 23.0f * edge
    + float3(1.0f, 0.381f, 0.163f) * 23.0f * kick
    + float3(0.16f, 0.42f, 0.96f) * 2.0f * spot(r, float3(0.61f, 0.63f, 0.67f), float3(3.0f, 4.0f, 1.9f));
}

// --- Portrait eyes and mouth ---

inline float portraitEllipse(float2 p, float2 radius) {
  return (length(p / radius) - 1.0f) * min(radius.x, radius.y);
}

inline float portraitBox(float2 p, float2 r, float roundness) {
  float2 d = abs(p) - r + float2(roundness);
  return length(max(d, float2(0.0f))) + min(0.0f, max(d.x, d.y)) - roundness;
}

inline float portraitIntersection(float a, float b, float k) {
  float h = max(0.0f, k - abs(a - b));
  return max(a, b) + 0.25f * h * h / k;
}

float3 portraitEyeInk(device const Agent &ag, float3 color, float2 p, float side, float aa) {
  float3 col = color;
  float4 eyes = ag.eyes;
  float4 face = ag.face;
  float4 lids = ag.lids;
  float4 mouth = ag.mouth;
  float4 stage = ag.stage;
  float resolution = ag.tint.w;
  float3 tint = ag.tint.xyz;
  float3 fire = ag.fire.xyz;

  float little = 1.0f - smoothstep(64.0f, 155.0f, resolution);
  float happy = smoothstep(0.24f, 0.88f, eyes.w);
  float asym = side * lids.y;
  float openness = clamp(eyes.z + asym * smoothstep(0.05f, 0.51f, eyes.z), 0.0f, 1.34f);
  float wide = smoothstep(0.96f, 1.33f, openness);
  float awake = smoothstep(0.07f, 0.335f, openness) * (1.0f - happy);
  float size = 1.0f + 0.11f * little;
  float2 gaze = face.zw;
  float cradle = stage.z * smoothstep(7.72f, 8.45f, stage.x) * (1.0f - smoothstep(9.41f, 9.66f, stage.x));
  gaze += float2(0.096f, -0.177f) * cradle;
  float turn = side * gaze.x;
  float angle = side * (face.y + 0.035f);
  float2 q = (p - float2(side * (0.144f + 0.007f * little + 0.005f * wide), 0.005f + 0.034f * asym)) / size;
  float ca = cos(angle);
  float sa = sin(angle);
  q = float2x2(float2(ca, -sa), float2(sa, ca)) * q;
  q.x *= 1.0f + 0.162f * turn;
  q.y *= 1.0f + 0.066f * turn;
  q.x -= 0.017f * gaze.x;
  q.y -= 0.009f * gaze.y;
  float w = 0.087f + 0.013f * wide;
  float h = 0.106f + 0.021f * wide;
  float x = clamp(q.x / w, -1.2f, 1.2f);
  float mid = lids.z * (1.0f - min(1.0f, openness)) * 0.094f;
  float a = max(0.008f, openness * 0.109f);
  float upper = mid + a + side * lids.x * q.x * 0.85f + 0.013f * (1.0f - x * x);
  float lower = mid - a + 0.031f * max(0.0f, mouth.x - 0.24f) * (1.0f - 0.58f * x * x)
    + 0.018f * lids.w * (1.0f - x * x) - 0.008f * (1.0f - abs(lids.z)) * (1.0f - x * x);
  float2 uv = q / float2(w, h);
  float lens = (length(uv) - 1.0f) * w;
  float aperture = max(q.y - upper, lower - q.y);
  float cut = portraitIntersection(lens, aperture, 0.053f);
  float smile = mix(0.86f * lids.w, 1.0f, happy);
  float crest = mix(mid, 0.006f, happy) + smile * (0.021f - 0.052f * x * x);
  float thick = 0.01f + 0.006f * happy + 0.007f * little;
  float shut = portraitBox(float2(q.x, q.y - crest), float2(0.069f + 0.009f * happy, thick), thick);
  float d = mix(shut, cut, awake);
  float shadow = exp(-sq((d - 0.006f) / 0.028f));
  float mask = 1.0f - smoothstep(-aa, aa, d);
  float3 ink = float3(0.001f, 0.002f, 0.01f);
  float reveal = smoothstep(0.35f, 0.94f, awake) * (1.0f - little);
  float2 iris = uv - float2(0.348f, 0.335f) * gaze + float2(0.037f * side, 0.0f);
  iris.y *= 1.092f;
  float rr = length(iris);
  float scatter = pow(max(0.0f, 0.58f - 0.45f * iris.y), 2.0f);
  float focus = 0.669f + 0.071f * wide + 0.047f * eyes.w - 0.057f * max(0.0f, lids.x);
  float irisMask = smoothstep(focus - 0.066f, focus + 0.052f, rr) * (1.0f - smoothstep(0.79f, 1.03f, rr));
  float3 rim = mix(float3(0.06f, 0.15f, 0.22f), 0.34f * fire + 0.23f * tint, 0.8f);
  float stria = sin(52.0f * iris.x + 8.0f * iris.y) * sin(59.0f * iris.y - 5.0f * iris.x);
  ink += reveal * irisMask * rim * scatter * (0.63f + 0.068f * stria);
  ink += reveal * (1.0f - smoothstep(0.025f, 0.105f, -lens)) * float3(0.006f, 0.015f, 0.052f);
  float farSide = smoothstep(0.899f, 1.043f, rr);
  float ambient = 0.135f + 0.418f * pow(clamp(-uv.y * 0.45f + 0.51f, 0.0f, 1.0f), 1.2f);
  float3 sky = mix(float3(0.4f, 0.59f, 0.82f), float3(0.83f, 0.92f, 0.96f), 0.58f - 0.25f * uv.y);
  ink = mix(ink, sky * ambient, reveal * farSide * (1.0f - smoothstep(0.879f, 1.054f, length(uv))));
  ink *= 1.0f - 0.75f * smoothstep(0.33f, 0.84f, uv.y);
  ink *= 1.0f - 0.74f * smoothstep(-0.04f, 0.0f, aperture);
  float2 eyeLight = uv - float2(0.22f, 0.194f) * gaze;
  float glint = portraitEllipse(eyeLight - float2(-0.273f, 0.33f), float2(0.254f, 0.232f));
  float pin = length(eyeLight - float2(0.237f, 0.128f)) - 0.088f;
  float shine = 1.0f - smoothstep(-aa / w - 0.018f, aa / w + 0.018f, glint);
  float sheen = exp(-sq((length(eyeLight - float2(0.02f, -0.26f)) - 0.96f) * 6.0f)) * smoothstep(0.03f, 0.87f, uv.y);
  ink += reveal * (float3(0.056f, 0.061f, 0.1f) * sheen + float3(0.043f * exp(-sq(glint * 4.8f))));
  ink = mix(ink, float3(1.0f, 0.99f, 0.95f), reveal * shine);
  float sun = stage.z * smoothstep(0.63f, 1.12f, stage.x) * (1.0f - smoothstep(10.18f, 10.84f, stage.x));
  float2 orb = uv - 0.55f * (ag.nodes[13].xy - eyes.xy) / max(0.31f, length(ag.nodes[13].xy - eyes.xy));
  float ember = exp(-sq(length(orb) * 7.1f));
  ink += float3(reveal * (0.65f - 0.52f * sun) * (1.0f - smoothstep(-aa / w, aa / w, pin)));
  ink += reveal * sun * float3(1.0f, 0.572f, 0.119f) * (1.173f * ember + 0.15f * exp(-sq(length(orb) * 3.0f)));

  float facing = clamp(0.5f - 0.44f * uv.y + 0.13f * uv.x, 0.0f, 1.0f);
  col *= 1.0f - (0.23f * shadow + 0.15f * exp(-sq(max(d, 0.0f) / 0.052f))) * (0.51f + 0.49f * awake);
  col += reveal * facing * facing * sqrt(fire) * 0.24f * exp(-sq((d - 0.005f) / 0.006f));
  col += reveal * float3(0.11f, 0.096f, 0.081f) * exp(-sq((d - 0.005f) / 0.005f) - sq((uv.x + 0.58f) / 0.19f)) * smoothstep(0.45f, 0.8f, uv.y);
  return mix(col, ink, mask);
}

float3 portraitBreath(device const Agent &ag, float3 color, float2 p, float aa) {
  float3 col = color;
  float resolution = ag.tint.w;
  float4 face = ag.face;
  float4 mouth = ag.mouth;
  float3 fire = ag.fire.xyz;

  float k = smoothstep(65.0f, 112.0f, resolution);
  float grin = mouth.x;
  float opening = mouth.y;
  float size = mouth.w;
  float2 q = p - float2(0.032f * face.z + 0.012f * mouth.z, -0.149f + 0.014f * face.w);
  float w = 0.092f * size;
  float x = clamp(q.x / w, -1.0f, 1.0f);
  float curve = grin * (0.017f + 0.021f * size) * (x * x - 0.46f) + 0.012f * mouth.z * x;
  float h = 0.008f + 0.035f * opening;
  q.y -= curve - 0.02f * opening;
  float d = portraitEllipse(q, float2(w, h));
  float line = portraitBox(q, float2(w, 0.0085f), 0.0084f);
  d = mix(line, d, smoothstep(0.01f, 0.33f, opening));
  float ink = 1.0f - smoothstep(-aa, aa, d);
  float3 lip = float3(0.003f, 0.005f, 0.018f);
  lip += float3(0.46f, 0.049f, 0.094f) * smoothstep(0.32f, 0.71f, opening)
    * smoothstep(-0.16f, -0.01f, -0.166f * length((q + float2(-0.01f, 0.044f)) / float2(w * 0.84f, 0.038f)));
  col *= 1.0f - 0.21f * k * exp(-sq((d - 0.003f) / 0.012f));
  col += k * 0.19f * sqrt(fire) * exp(-sq((d - 0.01f) / 0.008f)) * (1.0f - smoothstep(-0.012f, 0.002f, q.y));
  return mix(col, lip, ink * k);
}

float3 portrait(device const Agent &ag, float3 col, float2 at, float soft) {
  float3 lip = portraitBreath(ag, col, at, soft);
  float3 left = portraitEyeInk(ag, lip, at, -1.0f, soft);
  return portraitEyeInk(ag, left, at, 1.0f, soft);
}

vertex GlassVarying glassVertex(
  uint vid [[vertex_id]],
  uint id [[instance_id]],
  device const Agent *agents [[buffer(0)]]
) {
  float2 uv = float2((vid & 1u) ? 1.0f : -1.0f, (vid & 2u) ? 1.0f : -1.0f);
  float4 rect = agents[id].rect;
  float angle = agents[id].center.z;
  GlassVarying out;
  out.pos = float4(rect.xy + uv * rect.zw, 0.0f, 1.0f);
  out.uv = uv;
  out.id = id;
  out.axis = float2(cos(angle), sin(angle));
  return out;
}

fragment float4 glassFragment(
  GlassVarying v [[stage_in]],
  device const Agent *agents [[buffer(0)]]
) {
  device const Agent &ag = agents[v.id];
  float4 center = ag.center;
  float4 face = ag.face;
  float4 camera = ag.spare;
  float4 stage = ag.stage;
  float seconds = stage.y;
  float resolution = ag.tint.w;
  bool compact = resolution <= 88.0f;
  float micro = 1.0f - smoothstep(42.0f, 96.0f, resolution);
  float zoom = stage.w > 0.0f ? stage.w : 1.0f;
  float2 screen = (v.uv * float2(camera.w, 1.0f) * camera.z + camera.xy) / zoom;
  float2x2 turn = float2x2(v.axis, float2(-v.axis.y, v.axis.x));
  float2 beyond = clamp((abs(screen) - float2(0.775f)) / 0.205f, float2(0.0f), float2(0.993f));
  float2 point = sign(screen) * (min(float2(0.775f), abs(screen)) + 0.1025f * log((float2(1.0f) + beyond) / (float2(1.0f) - beyond)));
  float2 local = transpose(turn) * (point - center.xy) / face.x;
  float2 p = local * float2(center.w, 1.0f / center.w);
  float2 seed = (turn * ag.nodes[13].xy) * face.x;
  float lit = stage.z * smoothstep(0.35f, 1.0f, stage.x) * (1.0f - smoothstep(10.05f, 11.21f, stage.x));
  float boundary = max(abs(screen.x), abs(screen.y));
  float4 hull = float4(-1.0f, 0.0f, 0.0f, 0.0f);
  if (boundary <= 1.05f) { hull = glassSurface(ag, p, micro); }
  float aa = max(0.00002f, 0.6f * fwidth(hull.x));
  float cover = boundary >= 1.014f ? 0.0f : smoothstep(-aa, aa, hull.x);
  if (cover < 0.001f) discard_fragment();
  if (ag.fire.w < -0.5f) {
    return float4(float3(0.93f, 0.94f, 0.96f) * cover, cover);
  }

  float3 tint = ag.tint.xyz;
  float3 fire = ag.fire.xyz;
  float4 dye = ag.dye;
  float4 light = ag.light;
  float2 at = local - ag.eyes.xy;
  float z = sqrt(max(0.0f, hull.x));
  float3 n = normalize(float3(turn * hull.yz, max(0.0001f, z)));
  float3 impactLight = float3(0.0f);
  if (dye.x >= 0.0f && dye.x < 0.68f) {
    float elapsed = dye.x;
    float2 origin = center.xy + turn * ag.nodes[9].xy * face.x;
    float2 radial = point - origin;
    float rlen = length(radial) + 0.001f;
    float age = elapsed * 3.17f;
    float front = rlen - age;
    float envelope = smoothstep(0.0f, 0.036f, elapsed) * (1.0f - smoothstep(0.121f, 0.594f, elapsed));
    float ring = exp(-sq(19.0f * front));
    float wake = exp(-sq(7.0f * (front + 0.133f)));
    float flash = exp(-sq(8.5f * (elapsed - 0.076f)) - sq(3.62f * rlen));
    float3 gleam = sqrt(fire);
    float3 warmth = float3(1.0f, 0.34f, 0.067f);
    impactLight = (0.51f * warmth + 0.22f * gleam) * flash
      + envelope * ((0.073f * warmth + 0.315f * gleam) * ring + 0.144f * fire * wake);
    float slope = 0.2f * envelope * (ring - 0.75f * wake) * smoothstep(0.012f, 0.076f, rlen);
    n = normalize(n + float3((radial / rlen) * slope, 0.0f));
  }
  float3 incident = float3(0.0f, 0.0f, -1.0f);
  float3 r = reflect(incident, n);
  float3 t = refract(incident, n, 1.0f / 1.465f);
  float2 stepXY = transpose(turn) * t.xy;
  float dist = clamp(2.0f * (-z * t.z - dot(hull.yz, stepXY)), 0.001f, 1.24f);
  float4 rear = float4(0.0f);
  uint refineSteps = compact ? 1u : 2u;
  for (uint i = 0u; i < refineSteps; i++) {
    rear = glassSurface(ag, p + stepXY * dist, micro);
    float zBack = z + t.z * dist;
    float delta = (rear.x - zBack * zBack) / max(0.12f, 2.0f * (dot(rear.yz, stepXY) + zBack * t.z));
    dist = clamp(dist + 0.85f * clamp(delta, -0.25f, 0.26f), 0.005f, 1.23f);
  }
  float3 exitN = normalize(float3(turn * rear.yz, z + t.z * dist));
  float path = dist * face.x;
  float3 bounce = reflect(t, exitN);
  float bend = dot(t, exitN);
  float2 back = point + t.xy * path;
  float3 through = normalize(t * 1.465f - exitN * (1.465f * bend - sqrt(max(0.015f, 1.0f - sq(1.465f) * (1.0f - bend * bend)))));
  float side = 1.0f - n.z;
  float fresnel = 0.036f + 0.964f * sq(side * side) * side;

  float lens = max(0.0f, 1.0f - n.z * n.z);
  float low = saturate(-0.78f * n.y - 0.67f * point.y - 0.28f * through.y + 0.31f * back.x);
  float2 flow = mix(back, point, 0.56f) - 0.41f * light.yz;
  float current = 0.071f * sin(5.4f * flow.x + 4.1f * dye.y + 2.0f * flow.y) + 0.047f * sin(10.0f * flow.x - 3.6f * dye.z + 2.0f * flow.y);
  float plume = flow.x + 0.18f * sin(5.0f * flow.y + 3.0f * dye.y) + dye.y - 0.21f * dye.w;
  float heat = exp(-sq(5.2f * plume) - sq(2.77f * (flow.y + 0.52f - 0.92f * dye.z)));
  float arc = flow.y + 0.217f + current + 0.42f * flow.x * flow.x + 0.12f * dye.w - 0.08f * n.x;
  float sheet = 1.0f - smoothstep(-0.145f, 0.175f, arc);
  float surround = exp(-sq(at.x * 2.85f) - sq(at.y * 4.3f));
  float energy = 0.9f + 0.24f * light.x;
  float m = through.y + 0.37f * through.x + 0.34f * back.x + 0.6f * back.y + 0.41f * current + 0.08f;
  float glow = bell(2.55f * m);
  float channel = bounce.y - 0.37f * bounce.x + 0.31f * back.y + current;
  float left = pow(saturate(dot(n.xy, float2(-0.868f, 0.43f))), 2.8f);
  float3 ice = sqrt(fire);
  float3 col;
  float inside = (1.0f - smoothstep(0.148f, 0.436f, length(point - center.xy))) * (1.0f - smoothstep(0.14f, 0.38f, z));
  float rough = mix(hull.w * 0.835f, 0.993f, inside);
  float3 reflection;
  if (compact) {
    reflection = compactStudio(r, micro) * fresnel * (1.0f - 0.83f * rough);
    col = tint * (0.215f + 0.24f * micro + 0.23f * smoothstep(0.0f, 0.82f, n.y - 0.35f * n.x) + 0.21f * sheet + (0.17f + 0.26f * micro) * surround + 0.09f * heat);
    col += fire * energy * (0.025f + 0.14f * micro + 0.29f * low * low + 0.17f * heat + 0.13f * sheet + 0.23f * bell(arc * 14.0f) * bell(flow.x * 2.0f));
    col += (fire * 0.26f + tint * 0.76f) * glow * lens + tint * (0.24f * bell(channel * 3.4f) * lens + 0.17f * sq(lens));
    col += fire * bell((channel - 0.21f) * 7.3f) * max(0.013f, -n.y) * (0.73f + 0.24f * n.x);
    col += ice * 1.84f * max(0.0f, -n.y - 0.11f) * bell((channel - 0.175f) * 15.0f) * smoothstep(0.14f, 0.95f, lens);
    col += float3(0.22f, 0.068f, 0.79f) * left * (0.163f + 0.591f * glow);
    col += float3(1.0f, 0.27f, 0.044f) * left * left * (0.11f + 0.36f * glow + 1.12f * bell((n.z - 0.45f) * 9.0f));
    col += float3(0.97f, 0.66f, 0.97f) * bell((n.z - 0.32f) * 14.0f) * left;
    col += fire * (0.9f * sq(side) * max(0.0f, n.x) + max(0.0f, -n.y) * bell((n.z - 0.279f) * 11.0f) * 1.6f);
    col += ice * 0.79f * bell((arc + 0.12f) * 21.0f) * heat * max(0.0f, -n.y);
    col *= 1.0f - mix(0.398f, 0.15f, micro) * bell((n.z - 0.61f) * 8.6f) * (1.0f - 0.63f * surround);
    float crown = spot(r, float3(-0.46f, 0.78f, 0.42f), float3(2.8f, 3.8f, 3.0f)) * micro * (1.0f - 0.85f * surround);
    col = col * (1.0f - fresnel * mix(1.0f, 0.78f, micro)) + reflection * (1.0f - 0.978f * smoothstep(0.0f, 0.81f, surround)) + float3(1.0f, 0.98f, 0.95f) * crown * 0.42f;
    col = mix(col, 0.34f * tint + (0.074f + 0.24f * low) * fire, 0.58f * inside);
    col += ice * 1.45f * bell((n.z - 0.455f) * 13.0f) * max(0.0f, -n.y - 0.31f) * (0.29f + 0.71f * bell(channel * 3.4f));
  } else {
    float wrap = spot(r, float3(-0.49f, 0.81f, 0.35f), float3(2.7f, 3.7f, 2.6f));
    reflection = mix(studio(r), float3(0.86f, 0.95f, 1.0f) * (2.22f * wrap + 0.1f), rough) * fresnel;
    float thickness = smoothstep(0.08f, 0.65f, path);
    float trapped = 1.0f - smoothstep(0.661f, 0.824f, bend);
    float crest = exp(-sq(arc * 17.0f)) * exp(-sq(flow.x * 2.0f));
    float top = smoothstep(-0.6f, 1.0f, n.y);
    float3 ink = pow(max(tint, float3(0.0001f)), float3(1.15f + path * 0.9f));
    float3 deep = ink * float3(0.74f, 0.56f, 0.68f);
    col = deep * (0.18f + 0.35f * low + 0.16f * top) + tint * (0.095f + 0.27f * sheet);
    col += tint * 0.27f * heat;
    col += fire * (0.035f + 0.48f * low * low + 0.17f * sheet + 0.27f * heat + 0.2f * crest) * energy * (0.46f + 0.54f * thickness);
    float edge = smoothstep(0.19f, 0.73f, side);
    float window = spot(through, float3(0.47f, 0.45f, -0.77f), float3(3.5f, 4.0f, 2.6f));
    float roof = spot(through, float3(-0.11f, 0.63f, -0.72f), float3(2.1f, 5.0f, 2.9f));
    float rim = exp(-sq((n.z - 0.45f) * 12.0f));
    float sparkle = spot(bounce, float3(0.34f, 0.51f, 0.63f), float3(4.0f, 6.0f, 2.0f));
    float line = spot(bounce, float3(-0.27f, 0.6f, 0.44f), float3(2.6f, 6.0f, 4.0f));
    float caustic = spot(bounce, float3(-0.66f, -0.43f, 0.47f), float3(4.0f, 3.0f, 2.0f));
    float3 refracted = (0.34f * tint + 0.94f * fire) * (0.56f * window + 0.38f * roof) + 0.87f * ice * exp(-sq((through.y - 0.63f) * 17.0f)) * low;
    float3 bounceLight = fire * (0.47f * line + 0.94f * sparkle + 0.67f * caustic);
    col += mix(refracted, bounceLight, trapped) * 0.81f;
    col += 0.38f * fire * (0.32f + 0.68f * low) * rim;
    col += ice * 0.66f * exp(-sq((n.z - 0.29f) * 13.0f)) * low;
    col += tint * 0.1f * edge;

    float lift = smoothstep(0.0f, 0.82f, n.y - 0.35f * n.x);
    float3 amber = float3(1.0f, 0.27f, 0.044f);
    float3 violet = float3(0.22f, 0.068f, 0.79f);
    float sweep = clamp(through.x * 0.62f + through.y * 0.52f - 0.12f, 0.0f, 1.0f);
    float shine = exp(-sq(11.3f * (m - 0.17f)));
    float twirl = exp(-sq(channel * 3.4f));
    col *= 0.26f + 0.22f * low + 0.205f * heat + 0.34f * clamp(n.x - 0.8f * n.y, 0.0f, 1.0f);
    col += fire * (0.26f * glow + 0.26f * shine) * lens;
    col += tint * (0.76f * glow + 0.24f * twirl) * lens;
    col += fire * (0.42f + 0.42f * energy) * exp(-sq((channel - 0.21f) * 7.3f)) * max(0.013f, -n.y) * (0.73f + 0.24f * n.x);
    col += ice * 2.74f * max(0.0f, -n.y - 0.11f) * exp(-sq((channel - 0.175f) * 24.5f)) * smoothstep(0.14f, 0.95f, lens);
    col += violet * left * (0.163f + 0.591f * glow + 0.34f * sweep);
    col += amber * left * left * (0.11f + 0.36f * glow + 1.12f * exp(-sq((n.z - 0.45f) * 9.0f)));
    col += float3(0.97f, 0.66f, 0.97f) * 1.01f * exp(-sq((n.z - 0.32f) * 24.0f)) * left;
    col += fire * 0.9f * sq(side) * max(0.0f, n.x);
    col += max(0.0f, -n.y) * fire * exp(-sq((n.z - 0.279f) * 17.5f)) * 1.6f;
    float cloud = exp(-sq((flow.y + 0.18f + 0.124f * sin(3.6f * flow.x - 0.52f + dye.w) + current) * 5.4f) - sq((flow.x + dye.y * 1.7f) * 2.7f));
    col += 0.21f * fire * cloud * (0.54f + 0.46f * thickness);
    col += ice * 0.79f * exp(-sq((arc + 0.12f) * 27.0f)) * heat * max(0.0f, -n.y);
    col += 0.14f * tint * sheet;
    col += 0.23f * tint * lift;
    col += 0.162f * surround * tint;
    float2 behind = back + through.xy * 0.88f;
    float belly = smoothstep(0.085f, 0.324f, -at.y) * (1.0f - 0.78f * fresnel) * thickness;
    float3 seen = mix(float3(0.008f, 0.004f, 0.079f), float3(0.037f, 0.074f, 0.235f), 0.56f + 0.38f * cos(behind.x * 6.45f + behind.y * 3.2f + 0.3f * seconds));
    float wave0 = behind.y + 0.13f * sin(behind.x * 5.4f + 0.31f * seconds) + 0.06f * dye.w + 0.09f * current - 0.13f;
    float edge0 = exp(-sq(wave0 * 11.0f));
    seen += tint * 0.45f * exp(-sq(wave0 * 5.2f));
    seen += mix(tint, fire, 0.5f) * 0.35f * edge0;
    seen += fire * 0.47f * (1.0f - smoothstep(-0.21f, 0.032f, wave0));
    col = mix(col, seen, 0.58f * belly);
    col += 0.37f * fire * exp(-sq(5.6f * (flow.x + 0.2f * dye.w - 0.15f)) - sq(8.0f * (flow.y + 0.383f - current))) * belly;
    col += fire * 0.59f * belly * exp(-sq((arc + 0.03f) * 18.0f)) * smoothstep(0.16f, 0.94f, heat);
    col += 0.22f * ice * exp(-sq((arc + 0.188f) * 26.0f)) * heat * belly;
    col += tint * 0.17f * sq(lens);
    float rearCurve = arc + 0.066f * through.x + 0.052f * sin(6.0f * through.y + 3.0f * dye.z);
    col += 0.71f * fire * exp(-sq(rearCurve * 17.0f)) * belly * exp(-sq((flow.x + 0.116f + dye.y) * 3.2f));
    col *= 1.0f - 0.252f * belly * exp(-sq((rearCurve - 0.11f) * 7.0f));
    col += 0.15f * ice * exp(-sq((rearCurve + 0.018f) * 38.0f)) * belly * exp(-sq((flow.x + 0.09f + dye.y) * 3.1f));
    col *= 1.0f - 0.25f * belly * exp(-sq((n.z - 0.839f) * 6.8f));
    col *= 1.0f - 0.398f * exp(-sq((n.z - 0.61f) * 8.6f)) * (1.0f - 0.63f * surround);
    col = col * (1.0f - fresnel) + reflection * (1.0f - 0.978f * smoothstep(0.0f, 0.81f, surround));
    col += ice * 1.9f * exp(-sq((n.z - 0.455f) * 22.0f)) * max(0.0f, -n.y - 0.31f) * (0.29f + 0.71f * twirl);
    col += fire * 1.45f * exp(-sq((n.z - 0.519f) * 31.0f)) * max(0.0f, -n.y - 0.51f) * (0.17f + 0.73f * glow);

    float flood = 0.5f + 0.5f * sin(2.1f * point.y + 1.6f * point.x + 0.78f * dye.y + 0.26f * dye.z);
    float depth = smoothstep(0.015f, 0.418f, path);
    float3 wash = mix(tint, fire, 0.09f + 0.26f * flood);
    float tide = point.y + 0.112f * sin(4.37f * point.x + 0.41f * seconds) + 0.19f - 0.055f * point.x
      + 0.08f * sin(2.48f * point.x - 0.58f * seconds) - 0.059f * through.y;
    float veil = exp(-sq((tide - 0.102f) * 3.83f));
    float bow = exp(-sq(tide * 12.3f));
    float poolLight = (0.49f + 0.51f * depth) * (1.0f - 0.72f * fresnel);
    float skyK = smoothstep(-0.76f, 0.6f, point.y);
    float far = smoothstep(-0.38f, 0.42f, point.x - 0.51f * point.y);
    float3 glass = tint * (0.012f + 0.032f * skyK) + wash * (0.083f * far + 0.006f)
      + fire * depth * (0.005f + 0.007f * flood) + 0.004f * sqrt(tint);
    col += 0.54f * glass * poolLight * (1.0f - 0.32f * surround);
    float plinth = 0.5f + 0.5f * sin(3.43f * point.y + 1.76f * point.x + dye.y);
    float3 washLight = mix(tint, fire, 0.11f + 0.28f * plinth);
    float sheen = exp(-sq(8.0f * (tide - 0.43f + 0.19f * point.x)));
    float bendLight = 0.55f * veil + 0.61f * sheen * skyK;
    float3 bed = washLight * (0.276f + 0.116f * skyK) + 0.024f * tint + 0.075f * fire * bendLight;
    col += 0.5f * ((bed - col) + sqrt((bed - col) * (bed - col) + 0.00074f)) * (0.264f * poolLight);
    col += tint * 0.031f * skyK * pow(max(0.0f, n.z), 3.0f) * (1.0f - 0.72f * surround);
    col += ice * 0.34f * shine * max(0.0f, n.x - 0.22f) * skyK;
    col += float3(1.0f, 0.87f, 1.0f) * spot(r, float3(0.33f, 0.87f, -0.13f), float3(3.2f, 8.0f, 5.4f)) * 0.136f * skyK;
    col += (fire * (0.79f * veil + 0.46f * bow) + 0.59f * tint * veil) * poolLight * 0.022f * (1.0f - 0.73f * surround);
    float2 lap = point - float2(0.56f, 0.64f) * light.yz;
    float swash = 0.126f * sin(seconds * 0.96f + lap.x * 4.57f) + 0.071f * sin(-seconds * 0.76f + lap.x * 6.21f);
    float basin = lap.y + 0.239f - 0.55f * lap.x * lap.x + swash + 0.055f * through.y - 0.047f * through.x;
    float horizon = lap.y + 0.248f - 0.29f * lap.x * lap.x + 0.083f * cos(3.1f * lap.x + 1.84f * dye.z) + 0.043f * n.x - 0.058f * through.x;
    float below = smoothstep(-0.04f, 0.165f, -basin) * (0.8f - 0.23f * lap.x);
    float strand = exp(-sq((basin + 0.009f) * 19.0f)) * exp(-sq(2.86f * lap.x + 0.38f));
    float hotSide = exp(-sq((horizon - 0.039f) * 7.5f)) * exp(-sq(3.2f * lap.x - 0.19f));
    float skyLine = exp(-sq((tide - 0.486f) * 8.4f)) * smoothstep(-0.21f, 0.53f, lap.x);
    float windowing = smoothstep(0.046f, 0.37f, path) * (1.0f - 0.82f * surround) * (1.0f - fresnel);
    float3 trans = mix(ink * 0.245f, tint * 0.28f, 0.27f) + fire * (0.31f * below + 0.38f * hotSide + 0.196f * skyLine) + 0.18f * ice * strand;
    col = mix(col, trans, 0.58f * 0.62f * windowing);
    col += 0.63f * windowing * (fire * strand * 0.76f + 0.27f * ice * hotSide);
    col += windowing * float3(0.083f, 0.023f, 0.152f) * (0.5f - 0.5f * n.x) * exp(-sq((tide - 0.43f) * 5.68f));
    col *= 1.0f - 0.71f * 0.16f * exp(-sq((n.z - 0.613f) * 7.2f)) * (1.0f - 0.61f * surround);
    col += float3(0.25f, 0.47f, 1.0f) * 0.741f * exp(-sq((n.z - 0.374f) * 25.0f)) * left;
    col += 0.68f * ice * pow(max(0.0f, -n.y), 3.0f) * exp(-sq(20.0f * (n.z - 0.473f))) * (0.68f + 0.32f * twirl);
    float3 bodyLight = tint * 0.269f + fire * (0.051f + 0.239f * low) + ice * 0.016f;
    col = mix(col, bodyLight, max(hull.w * 0.29f, inside * 0.77f) * (1.0f - 0.79f * surround) * (1.0f - 0.3f * fresnel));
    float glazing = (1.0f - 0.96f * surround) * (1.0f - 0.95f * inside);
    float zone = 0.57f * skyK + 0.43f * exp(-sq(4.3f * (basin + 0.16f)));
    float attenuation = exp(-sq((n.z - 0.884f) * 6.9f)) * zone;
    col *= 1.0f - 0.586f * glazing * attenuation;
    col += glazing * reflection * (0.409f + 0.458f * attenuation);
    col += 0.34f * ice * glazing * spot(r, float3(-0.395f, 0.879f, 0.37f), float3(8.0f, 8.0f, 17.0f));
    if (resolution > 116.0f) {
      float2 v1 = mix(back, point, 0.73f) - 0.52f * light.yz;
      float2 motion = float2(0.033f * sin(2.0f * seconds + 0.7f * dye.z + v1.y * 6.0f), -0.083f * seconds);
      float2 cell = float2(5.0f, 5.0f) * (v1 + motion);
      float2 tile = floor(cell);
      float3 hash = fract(float3(tile.xyx) * float3(0.1031f, 0.1030f, 0.0973f));
      hash += float3(dot(hash, hash.yxz + float3(33.33f)));
      float3 rand = fract((hash.xxy + hash.yxx) * hash.zyx);
      float radius = 0.019f + 0.055f * pow(rand.z, 4.0f);
      float2 bubble = (fract(cell) - float2(0.19f) - 0.62f * rand.xy) / radius;
      float b = length(bubble);
      float blur = clamp(9.2f / (resolution * radius), 0.095f, 0.83f);
      float weight = (1.0f - smoothstep(1.0f - blur, 1.0f + blur, b)) * (1.0f - smoothstep(0.1f, 0.66f, surround)) * smoothstep(0.13f, 0.42f, path) * (0.26f + 0.66f * rand.z);
      col *= 1.0f - 0.55f * weight;
      col += weight * ice * exp(-sq((b - 0.82f) * 3.0f)) * (0.46f - 0.31f * bubble.y);
      col += weight * float3(1.0f, 0.89f, 0.66f) * 3.9f * exp(-dot(bubble + float2(0.365f, -0.53f), bubble + float2(0.365f, -0.53f)) * 13.0f);
    }
    col += ice * 0.113f * fresnel;
  }

  col += impactLight * (0.38f + 0.62f * n.z);

  if (lit > 0.001f) {
    float gap = length(point - seed);
    float2 dir = normalize(seed - point + float2(0.00002f));
    float catches = max(0.0f, dot(n.xy, dir) + 0.08f);
    float3 ray = float3(1.0f, 0.467f, 0.096f);
    float key = pow(catches, 3.0f) * exp(-sq(gap * 1.76f));
    float pearlImage = exp(-sq(length(back - seed) * 4.1f));
    col += lit * ray * ((1.0f - smoothstep(10.27f, 10.83f, stage.x)) * (1.72f * key + 0.319f * pearlImage));
    float2 delta = p - ag.nodes[13].xy;
    float w = delta.x - ag.profile[13].y * delta.y;
    float pearlH = ag.profile[13].x - dot(float2(w * w, delta.y * delta.y), ag.nodes[13].zw);
    float weight = (1.0f - smoothstep(0.00024f, 0.0046f, max(0.0f, hull.x - pearlH))) * smoothstep(-0.002f, 0.001f, pearlH);
    float2 hand = point - seed;
    float capture = stage.z * smoothstep(7.03f, 7.24f, stage.x) * (1.0f - smoothstep(10.2f, 10.76f, stage.x));
    float rim = exp(-sq((hand.y + 0.137f - 0.09f * sq(hand.x)) * 57.0f) - sq(8.0f * hand.x));
    float reflectedBand = exp(-sq((hand.y + 0.213f + 0.051f * sin(hand.x * 18.0f)) * 26.0f) - sq(5.0f * hand.x));
    col += capture * float3(1.0f, 0.39f, 0.047f) * (1.33f * rim + 0.39f * reflectedBand);
    float farewell = stage.z * smoothstep(10.04f, 10.38f, stage.x) * (1.0f - smoothstep(10.42f, 11.18f, stage.x));
    col += farewell * float3(1.0f, 0.41f, 0.056f) * exp(-sq(length(flow + float2(0.01f, 0.119f)) * 5.4f)) * 0.34f;
    float3 pearl = mix(float3(1.31f, 0.235f, 0.013f), float3(2.31f, 0.969f, 0.188f), max(0.0f, -n.y));
    pearl += float3(2.21f, 1.92f, 0.813f) * exp(-sq(gap * 15.0f)) + 0.56f * reflection;
    pearl += float3(0.94f, 0.75f, 0.43f) * exp(-sq((n.z - 0.49f) * 18.0f));
    col = mix(col, pearl, weight * lit);
  }
  if (stage.z > 0.0f && stage.x > 10.06f && stage.x < 11.83f) {
    float melt = smoothstep(10.06f, 10.49f, stage.x);
    float thump = exp(-sq((stage.x - 10.73f) * 7.1f)) + 0.6f * exp(-sq((stage.x - 11.12f) * 8.65f));
    float2 hot = mix(seed, light.yz + float2(0.012f, -0.254f - 0.064f * sin(6.54f * stage.x)), smoothstep(10.09f, 10.87f, stage.x));
    float2 flame = mix(back, point, 0.69f) - hot;
    flame.x += 0.076f * sin(12.0f * flame.y + 4.8f * seconds);
    float flare = stage.z * melt * (1.0f - smoothstep(10.83f, 11.83f, stage.x));
    col *= float3(1.0f) - flare * float3(0.22f, 0.57f, 0.94f) * exp(-sq(length(flame) * 5.2f));
    col += flare * float3(0.94f, 0.26f, 0.019f) * exp(-sq(length(flame) * 5.6f)) * (0.82f + 0.76f * thump);
    col += flare * float3(1.0f, 0.73f, 0.136f) * exp(-sq(length(flame * float2(1.11f, 0.78f)) * 12.3f)) * (1.03f + 0.81f * thump);
  }

  float little = compact ? 0.0f : (1.0f - smoothstep(88.0f, 144.0f, resolution));
  col = printLight(col + (little * 0.14f + micro * 0.12f) * tint);
  if (ag.fire.w > 0.5f) {
    if (compact) {
      if (abs(at.x) < 0.48f && abs(at.y) < 0.44f) {
        col = compactExpression(ag, col, at, 2.0f / (resolution * face.x), micro);
      }
    } else {
      col = portrait(ag, col, at, 0.99f / resolution);
    }
  }
  float alpha = cover * (0.938f + 0.05f * side);
  float3 grain = float3(pixelGrain(v.pos.xy) * 0.004f);
  return float4((srgb(col) + grain) * alpha, alpha);
}

// ============================================================================
// 2. Native HUD Primitives (Rounded Boxes, Swatch Gradients, Strokes, Glyphs)
// ============================================================================

inline float3 rgbOf(uint color) {
  return float3((color >> 16) & 255u, (color >> 8) & 255u, color & 255u) / 255.0f;
}

struct HudBox {
  float4 rect;
  float4 clip;
  float radius;
  float borderWidth;
  uint color;
  uint color2;
  uint borderColor;
  float alpha;
  float borderAlpha;
  uint flags; // bit 0: has border, bit 1: gradient swatch circle
};

struct HudBoxOut {
  float4 pos [[position]];
  uint idx [[flat]];
};

vertex HudBoxOut hudBoxVertex(
  uint vid [[vertex_id]],
  uint idx [[instance_id]],
  device const HudBox *boxes [[buffer(0)]],
  constant float2 &size [[buffer(1)]]
) {
  HudBox b = boxes[idx];
  float x0 = max(floor(b.rect.x) - 1.0f, floor(b.clip.x));
  float y0 = max(floor(b.rect.y) - 1.0f, floor(b.clip.y));
  float x1 = min(ceil(b.rect.z) + 1.0f, ceil(b.clip.z));
  float y1 = min(ceil(b.rect.w) + 1.0f, ceil(b.clip.w));
  if (x1 <= x0 || y1 <= y0) return { float4(2.0f, 2.0f, 0.0f, 1.0f), idx };
  float2 at = float2((vid & 1u) ? x1 : x0, (vid & 2u) ? y1 : y0);
  return { float4(at.x / size.x * 2.0f - 1.0f, 1.0f - at.y / size.y * 2.0f, 0.0f, 1.0f), idx };
}

inline float roundedBoxAlpha(float2 at, float4 rect, float radius) {
  float2 halfSize = (rect.zw - rect.xy) * 0.5f;
  float2 center = (rect.xy + rect.zw) * 0.5f;
  float r = max(0.0f, min(radius, min(halfSize.x, halfSize.y)));
  float2 q = abs(at - center) - (halfSize - r);
  float dist = length(max(q, 0.0f)) + min(max(q.x, q.y), 0.0f) - r;
  return saturate(0.5f - dist);
}

fragment float4 hudBoxFragment(HudBoxOut in [[stage_in]], device const HudBox *boxes [[buffer(0)]]) {
  HudBox b = boxes[in.idx];
  float2 at = in.pos.xy;
  float outer = roundedBoxAlpha(at, b.rect, b.radius);
  if (outer <= 0.001f) discard_fragment();
  float2 cut = saturate(min(at - b.clip.xy, b.clip.zw - at) + 0.5f);
  float mask = outer * cut.x * cut.y;

  float3 fillCol = rgbOf(b.color);
  if ((b.flags & 2u) != 0u) {
    float2 uv = (at - b.rect.xy) / max(float2(1.0f), b.rect.zw - b.rect.xy);
    float grad = saturate((uv.x * 0.34f + uv.y * 0.94f - 0.35f) / 0.65f);
    fillCol = mix(rgbOf(b.color), rgbOf(b.color2), grad);
    float2 hl = (uv - float2(0.30f, 0.22f)) / float2(0.28f, 0.22f);
    float spec = exp(-dot(hl, hl) * 2.8f) * 0.52f;
    fillCol = mix(fillCol, float3(1.0f), spec);
  }
  float4 outCol = float4(fillCol * b.alpha, b.alpha);
  if ((b.flags & 1u) != 0u) {
    float bw = b.borderWidth;
    float4 innerRect = float4(b.rect.xy + bw, b.rect.zw - bw);
    float inner = (innerRect.z > innerRect.x && innerRect.w > innerRect.y)
      ? roundedBoxAlpha(at, innerRect, max(0.0f, b.radius - bw))
      : 0.0f;
    float edge = saturate(1.0f - inner);
    float4 borderPremul = float4(rgbOf(b.borderColor) * b.borderAlpha, b.borderAlpha);
    // Composite border over fill (premultiplied)
    outCol = borderPremul * edge + outCol * (1.0f - borderPremul.a * edge);
  }
  return outCol * mask;
}

struct HudSegment {
  float x1, y1, x2, y2;
  float stroke;
  uint color;
  float alpha;
  uint pad;
};

struct HudSegmentOut {
  float4 pos [[position]];
  float2 a [[flat]];
  float2 b [[flat]];
  float radius [[flat]];
  float3 color [[flat]];
  float alpha [[flat]];
};

vertex HudSegmentOut hudSegmentVertex(
  uint vid [[vertex_id]],
  uint idx [[instance_id]],
  device const HudSegment *segs [[buffer(0)]],
  constant float2 &size [[buffer(1)]]
) {
  HudSegment s = segs[idx];
  float r = s.stroke * 0.5f;
  float x0 = floor(min(s.x1, s.x2) - r) - 1.0f;
  float y0 = floor(min(s.y1, s.y2) - r) - 1.0f;
  float x1 = ceil(max(s.x1, s.x2) + r) + 1.0f;
  float y1 = ceil(max(s.y1, s.y2) + r) + 1.0f;
  float2 at = float2((vid & 1u) ? x1 : x0, (vid & 2u) ? y1 : y0);
  return { float4(at.x / size.x * 2.0f - 1.0f, 1.0f - at.y / size.y * 2.0f, 0.0f, 1.0f), float2(s.x1, s.y1), float2(s.x2, s.y2), r, rgbOf(s.color), s.alpha };
}

fragment float4 hudSegmentFragment(HudSegmentOut in [[stage_in]]) {
  float2 at = in.pos.xy;
  float2 ab = in.b - in.a;
  float t = saturate(dot(at - in.a, ab) / max(dot(ab, ab), 1e-6f));
  float dist = length((at - in.a) - ab * t);
  float cov = min(saturate(in.radius - dist + 0.5f), 2.0f * in.radius);
  return float4(in.color, 1.0f) * (cov * in.alpha);
}

struct HudGlyph {
  float4 rect;
  float4 clip;
  float2 uv;
  uint color;
  float alpha;
};

struct HudGlyphOut {
  float4 pos [[position]];
  float2 uv;
  float4 clip [[flat]];
  half3 color [[flat]];
  half alpha [[flat]];
};

vertex HudGlyphOut hudGlyphVertex(
  uint vid [[vertex_id]],
  uint idx [[instance_id]],
  device const HudGlyph *glyphs [[buffer(0)]],
  constant float2 &size [[buffer(1)]]
) {
  HudGlyph g = glyphs[idx];
  float x0 = max(g.rect.x, floor(g.clip.x));
  float y0 = max(g.rect.y, floor(g.clip.y));
  float x1 = min(g.rect.z, ceil(g.clip.z));
  float y1 = min(g.rect.w, ceil(g.clip.w));
  if (x1 <= x0 || y1 <= y0) return { float4(2.0f, 2.0f, 0.0f, 1.0f), float2(0.0f), float4(0.0f), half3(0.0h), 0.0h };
  float2 at = float2((vid & 1u) ? x1 : x0, (vid & 2u) ? y1 : y0);
  float2 uv = g.uv + (at - g.rect.xy);
  uint c = g.color;
  half3 col = half3(half((c >> 16) & 255u), half((c >> 8) & 255u), half(c & 255u)) * (1.0h / 255.0h);
  return { float4(at.x / size.x * 2.0f - 1.0f, 1.0f - at.y / size.y * 2.0f, 0.0f, 1.0f), uv, g.clip, col, half(g.alpha) };
}

fragment half4 hudGlyphFragment(HudGlyphOut in [[stage_in]], texture2d<half> atlas [[texture(0)]]) {
  constexpr sampler s(coord::pixel, filter::nearest);
  half a = atlas.sample(s, in.uv).r;
  float2 at = in.pos.xy;
  float2 cut = saturate(min(at - in.clip.xy, in.clip.zw - at) + 0.5f);
  return half4(in.color, 1.0h) * (a * in.alpha * half(cut.x * cut.y));
}
`;
