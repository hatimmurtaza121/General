import type { Picture } from "./picture";
import { createRng, shuffleInPlace } from "./rng";

export interface Cloud {
  count: number;
  /** x, y in [-1, 1] (y up), z in [-0.5, 0.5] (positive is nearer the viewer). */
  positions: Float32Array;
  /** Per-grain colour in [0, 1]. */
  colors: Float32Array;
}

export interface SampleOptions {
  seed?: number;
  /** Scales the picture's 3D shape (or, without one, how far bright parts stand out). 0 is flat; default 1. */
  depth?: number;
}

/** A loose, faint haze of grains in a ball around the picture: where the sand starts before the first picture forms. */
export function dustCloud(count: number, seed = 1): Cloud {
  const rng = createRng(seed);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    // uniform direction, radius biased outward so the haze is open in the middle
    const u = rng() * 2 - 1;
    const phi = rng() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    const r = 0.5 + 1.05 * Math.cbrt(rng());
    positions[i * 3] = r * s * Math.cos(phi);
    positions[i * 3 + 1] = r * s * Math.sin(phi);
    positions[i * 3 + 2] = r * u * 0.6;
    const c = 0.15 + 0.25 * rng();
    colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = c;
  }
  return { count, positions, colors };
}

/**
 * Turn a picture into a cloud of grains.
 * Grains land in proportion to brightness, with extra weight on edges so outlines stay sharp.
 * The output order is shuffled, so grain i of one cloud pairs with a random place in another.
 */
export function sampleCloud(pic: Picture, count: number, opts: SampleOptions = {}): Cloud {
  const { size, rgb, alpha } = pic;
  const n = size * size;
  const rng = createRng(opts.seed ?? 1);
  const depth = Math.min(2, Math.max(0, opts.depth ?? 1));
  const { height, shell, extrude = 0 } = pic;

  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    lum[i] = 0.2126 * rgb[i * 3] + 0.7152 * rgb[i * 3 + 1] + 0.0722 * rgb[i * 3 + 2];
  }

  const weight = new Float32Array(n);
  let total = 0;
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const i = row * size + col;
      if (alpha[i] < 0.03) continue;
      const dx = lum[row * size + Math.min(size - 1, col + 1)] - lum[row * size + Math.max(0, col - 1)];
      const dy = lum[Math.min(size - 1, row + 1) * size + col] - lum[Math.max(0, row - 1) * size + col];
      const edge = Math.min(1, 3 * Math.hypot(dx, dy));
      const w = alpha[i] * (0.004 + Math.pow(lum[i], 1.25) + 0.5 * edge * (0.3 + lum[i]));
      weight[i] = w;
      total += w;
    }
  }

  // Nothing to go on (an all-transparent picture): spread grains evenly instead of failing.
  if (!(total > 0)) {
    weight.fill(1);
    total = n;
  }

  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  let emitted = 0;
  let lastPixel = 0;

  const emit = (i: number) => {
    const row = Math.floor(i / size);
    const col = i - row * size;
    const k = emitted * 3;
    positions[k] = ((col + rng()) / size) * 2 - 1;
    positions[k + 1] = 1 - ((row + rng()) / size) * 2;
    // the shape: a height map if the picture has one, otherwise brightness (bright stands nearer)
    let base = height ? height[i] : (lum[i] - 0.5) * 0.6;
    if (shell && rng() < 0.5) base = -base;
    if (extrude > 0) base += extrude * (rng() * 2 - 1);
    const z = base * depth + (rng() - 0.5) * 0.02;
    positions[k + 2] = Math.max(-1, Math.min(1, z));

    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    const m = Math.max(r, g, b);
    if (m < 0.02) {
      colors[k] = colors[k + 1] = colors[k + 2] = 0.12;
    } else {
      // Density already carries brightness, so each grain keeps its hue at a fairly even strength.
      const s = (0.5 + 0.5 * lum[i]) / m;
      colors[k] = Math.min(1, r * s);
      colors[k + 1] = Math.min(1, g * s);
      colors[k + 2] = Math.min(1, b * s);
    }
    emitted++;
  };

  // Systematic resampling: one random offset, then evenly spaced picks along the running weight.
  const step = total / count;
  let next = rng() * step;
  let running = 0;
  for (let i = 0; i < n && emitted < count; i++) {
    const w = weight[i];
    if (w <= 0) continue;
    lastPixel = i;
    running += w;
    while (running > next && emitted < count) {
      emit(i);
      next += step;
    }
  }
  // Floating-point rounding can leave a grain or two short.
  while (emitted < count) emit(lastPixel);

  shuffleInPlace(count, rng, (a, b) => {
    for (let c = 0; c < 3; c++) {
      const pa = a * 3 + c;
      const pb = b * 3 + c;
      let t = positions[pa];
      positions[pa] = positions[pb];
      positions[pb] = t;
      t = colors[pa];
      colors[pa] = colors[pb];
      colors[pb] = t;
    }
  });

  return { count, positions, colors };
}
