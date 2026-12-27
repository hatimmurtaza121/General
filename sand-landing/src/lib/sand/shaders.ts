/**
 * The whole animation lives in the vertex shader: every grain works out where it is this frame
 * from its home in the current picture, its home in the next one, and a few per-grain random numbers.
 */
export const VERTEX_SHADER = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aFrom;
layout(location = 1) in vec3 aTo;
layout(location = 2) in vec3 aColFrom;
layout(location = 3) in vec3 aColTo;

uniform mat4 uViewProj;
uniform float uTime;        // seconds, paused while off screen
uniform float uProgress;    // 0..1 through a transition
uniform float uSeed;        // changes every transition so grains leave in a new order each time
uniform vec4 uLine;         // xy: a point on the drift line, zw: unit normal toward the side that blows away
uniform vec3 uWind;         // xy: unit direction the sand travels, z: strength (0 = still)
uniform float uDrift;       // 0..1: how much of the sand is blowing away at any moment
uniform vec4 uPointer;      // xy: pointer in clip space, zw: its recent velocity
uniform float uAspect;
uniform float uPointPx;     // grain size in pixels at distance 1
uniform float uGain;        // overall brightness
uniform float uFade;        // 0..1 fade for the first moments

out vec3 vColor;

const float PI = 3.14159265;

uint mixBits(uint x) {
  x ^= x >> 16; x *= 0x21f0aaadu;
  x ^= x >> 15; x *= 0x735a2d97u;
  x ^= x >> 15;
  return x;
}
float rand(uint id, uint salt) { return float(mixBits(id * 0x9E3779B9u ^ salt) >> 8) * (1.0 / 16777216.0); }

float easeQuint(float s) { s = clamp(s, 0.0, 1.0); return s * s * s * (s * (s * 6.0 - 15.0) + 10.0); }

// A cheap, smooth, divergence-ish "air" field: sums of sines in each axis.
vec3 air(vec3 p, float t) {
  return 0.5 * vec3(
    sin(1.9 * p.y + t) + sin(2.9 * p.z - 0.6 * t + p.x),
    sin(2.3 * p.x - 0.8 * t) + sin(3.1 * p.z + 0.5 * t + p.y),
    sin(3.4 * p.x + 0.4 * t) + sin(2.6 * p.y - 0.9 * t));
}

void main() {
  uint id = uint(gl_VertexID);
  float rA = rand(id, 0x1234u), rB = rand(id, 0x2345u), rC = rand(id, 0x3456u);
  float rD = rand(id, 0x4567u), rE = rand(id, 0x5678u);

  // ---- travel between pictures -------------------------------------------------------------
  uint s = uint(uSeed);
  float delay = rand(id, s * 0x51u + 7u);
  const float stagger = 0.65;
  float e = easeQuint(uProgress * (1.0 + stagger) - delay * stagger);
  float inFlight = sin(PI * e);                          // 0 at both homes, 1 halfway
  vec3 kick = vec3(rand(id, s + 101u), rand(id, s + 202u), rand(id, s + 303u)) * 2.0 - 1.0;

  vec3 p = mix(aFrom, aTo, e);
  vec3 color = mix(aColFrom, aColTo, e);

  // thrown outward from the centre and toward the viewer, most a little, a few a long way
  vec3 outward = normalize(vec3(aFrom.xy * 0.8 + kick.xy * 0.9, 0.35 + abs(kick.z)));
  float reachT = 0.12 + 0.88 * rC * rC;
  p += outward * inFlight * 0.6 * reachT;
  p += kick * inFlight * 0.07;
  p += air(p * 1.5 + kick, uTime * 1.2) * inFlight * 0.07;

  // ---- the resting picture breathes and shimmers -----------------------------------------------
  float breath = sin(uTime * 0.55);
  p.xy *= 1.0 + 0.009 * breath;
  p += air(p * 2.2 + rB * 3.0, uTime * 0.25) * 0.003;

  // ---- drift: past the line, grains take turns blowing away and re-forming at home ------------
  vec2 rel = p.xy - uLine.xy;
  float along = dot(rel, vec2(-uLine.w, uLine.z));
  float wobble = 0.1 * sin(along * 3.2 + uTime * 0.14) + 0.05 * sin(along * 7.1 - uTime * 0.1 + 1.3);
  float jag = (rE - 0.5) * 0.32;                         // every grain feels the line a bit early or late
  // more drift: the blowing region reaches further into the picture
  float exposure = smoothstep(-0.05 - 0.3 * uDrift, 0.95 - 0.4 * uDrift, dot(rel, uLine.zw) + wobble + jag);
  exposure *= step(0.001, uWind.z);

  float visible = 1.0, away = 0.0, density = 1.0;
  if (exposure > 0.0) {
    float cycle = 3.4 + 5.6 * rA;                        // each grain has its own rhythm
    float phase = fract(uTime / cycle + rB);
    // near the line grains mostly stay put; more drift means they spend less time at home
    float rest = mix(mix(0.88, 0.5, uDrift), mix(0.08, 0.0, uDrift), exposure);
    away = max(0.0, (phase - rest) / (1.0 - rest));
    float travelled = away * sqrt(away);                 // slow to let go, then picks up speed
    float reach = uWind.z * exposure * (0.5 + 0.9 * rC) * 2.1;
    p.xy += uWind.xy * reach * travelled;
    p += air(p * 1.7 + vec3(rD * 7.0, rA * 5.0, rC * 3.0), uTime * 0.3 + phase * 2.5) * travelled * reach * 0.3;
    p.z += (rD - 0.5) * travelled * reach * 0.6;

    float appear = smoothstep(0.0, 0.06, phase);
    float vanish = 1.0 - smoothstep(0.3, 1.0, away);
    visible = mix(1.0, appear * vanish, smoothstep(0.0, 0.3, exposure));
    density = 1.0 - 0.55 * exposure * exposure;          // the far side thins out
  }

  // ---- project, then let the pointer push grains like a hand through smoke --------------------
  vec4 clip = uViewProj * vec4(p, 1.0);
  float w = max(clip.w, 0.05);
  vec2 screen = clip.xy / w;
  vec2 d = (screen - uPointer.xy) * vec2(uAspect, 1.0);
  float touch = exp(-dot(d, d) * 28.0);
  vec2 swirlDir = vec2(-uPointer.w, uPointer.z) * (rB - 0.5) * 1.2;
  clip.xy += (uPointer.zw + swirlDir) * touch * (0.4 + 1.1 * rA) * 0.045 * w;

  float size = uPointPx * (0.6 + 0.85 * rC) / w * (1.0 - 0.4 * away);
  gl_PointSize = max(size, 1.0);
  gl_Position = clip;

  float sub = min(1.0, size);                            // grains under a pixel fade instead of popping
  // depth cue: grains further back are dimmer, so the shape reads in the round
  float near = clamp(p.z * 0.6 + 0.5, 0.0, 1.0);
  vColor = color * uGain * uFade * visible * density * sub * sub * mix(0.35, 1.2, near) * (1.0 - 0.25 * inFlight);
}
`;

export const FRAGMENT_SHADER = /* glsl */ `#version 300 es
precision mediump float;
in vec3 vColor;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord * 2.0 - 1.0);
  float a = 1.0 - smoothstep(0.25, 1.0, r);   // soft round grain
  outColor = vec4(vColor * a, 1.0);
}
`;
