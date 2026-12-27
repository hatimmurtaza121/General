/**
 * Procedural pictures: functions of (x, y) in [-1, 1] (y up) that return brightness in [0, 1].
 * They need no image files and look crisp at any resolution.
 */

function hash2(ix: number, iy: number): number {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise in [0, 1]. */
function noise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Two octaves of value noise, in [0, 1]. */
function grain(x: number, y: number, scale: number): number {
  return (noise(x * scale, y * scale) * 2 + noise(x * scale * 2.1 + 17, y * scale * 2.1 + 5)) / 3;
}

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

const TAIJI_R = 0.8;
const TAIJI_RIM = 0.022;

/** Which part of the yin-yang (x, y) falls in. */
function taijiRegion(x: number, y: number): "out" | "rim" | "light" | "dark" {
  const R = TAIJI_R;
  const r = Math.hypot(x, y);
  if (r > R + TAIJI_RIM) return "out";
  if (r > R - TAIJI_RIM) return "rim";
  const half = R / 2;
  const eye = R / 8;
  const dTop = Math.hypot(x, y - half);
  const dBottom = Math.hypot(x, y + half);
  if (dTop < eye) return "dark";
  if (dBottom < eye) return "light";
  if (dTop < half) return "light";
  if (dBottom < half) return "dark";
  return x < 0 ? "light" : "dark";
}

/** Yin-yang: light fish on the left (head at the top), dark fish on the right, eyes inverted, thin rim. */
export function taiji(x: number, y: number): number {
  switch (taijiRegion(x, y)) {
    case "out":
      return 0;
    case "rim":
      return 0.85; // the outline that keeps the dark half readable
    case "dark":
      return 0.02;
    default:
      return clamp(0.86 + 0.14 * grain(x, y, 9));
  }
}

/** Yin-yang shape: a domed lens, with the light fish raised above the dark one. */
export function taijiHeight(x: number, y: number): number {
  const region = taijiRegion(x, y);
  if (region === "out") return 0;
  const r = Math.min(1, Math.hypot(x, y) / TAIJI_R);
  const dome = 0.32 * Math.sqrt(1 - r * r);
  if (region === "light") return dome + 0.07;
  if (region === "dark") return dome - 0.07;
  return dome;
}

/** Orb shape: the front of a true sphere (use with shell for the back half too). */
export function orbHeight(x: number, y: number): number {
  const R = 0.72;
  const r2 = x * x + y * y;
  return r2 >= R * R ? 0 : Math.sqrt(R * R - r2);
}

/** Ripple shape: rings as real ridges and troughs on a shallow cone. */
export function rippleHeight(x: number, y: number): number {
  const r = Math.hypot(x, y);
  if (r > 0.85) return 0;
  const fall = Math.exp(-r * 1.2);
  return 0.11 * Math.cos(r * 34) * fall + 0.22 * (1 - r / 0.85);
}

/** A lit sphere with a mottled surface, light from the upper left. */
export function orb(x: number, y: number): number {
  const R = 0.72;
  const r = Math.hypot(x, y) / R;
  if (r >= 1) return 0;
  const nz = Math.sqrt(1 - r * r);
  const nx = x / R;
  const ny = y / R;
  // light direction (normalised (-0.5, 0.5, 0.7))
  const lambert = Math.max(0, -0.5 * nx + 0.5 * ny + 0.7 * nz) / 1.0247;
  const mottle = 0.55 + 0.6 * grain(x + 0.6 * grain(x, y, 3), y, 5);
  const rimLight = 0.06 * (1 - nz);
  return clamp(Math.pow(lambert, 0.8) * mottle + rimLight);
}

/** Concentric rings that fade out from the centre. */
export function ripple(x: number, y: number): number {
  const r = Math.hypot(x, y);
  if (r > 0.85) return 0;
  const wave = 0.5 + 0.5 * Math.cos(r * 34);
  const sharp = Math.pow(wave, 3);
  const fall = Math.exp(-r * 1.6) * (1 - Math.pow(r / 0.85, 6));
  return clamp(sharp * fall * (0.85 + 0.15 * grain(x, y, 12)));
}
