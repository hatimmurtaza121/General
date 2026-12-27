/** A square picture: linear-ish RGB in [0, 1] (premultiplied by alpha) and coverage alpha in [0, 1]. Row 0 is the top. */
export interface Picture {
  size: number;
  rgb: Float32Array;
  alpha: Float32Array;
  /** Optional 3D shape: how far each pixel stands toward the viewer, in world units at depth 1. Without it, depth comes from brightness. */
  height?: Float32Array;
  /** Mirror grains randomly to the back as well (turns a dome into a whole sphere). */
  shell?: boolean;
  /** Give the shape this much thickness either side, like a solid block. */
  extrude?: number;
}

export interface ShapeOptions {
  height?: (x: number, y: number) => number;
  shell?: boolean;
  extrude?: number;
}

/** Sample a brightness function of (x, y) in [-1, 1] (y up) at pixel centres, with an optional 3D shape. */
export function rasterize(fn: (x: number, y: number) => number, size: number, shape: ShapeOptions = {}): Picture {
  const rgb = new Float32Array(size * size * 3);
  const alpha = new Float32Array(size * size).fill(1);
  const height = shape.height ? new Float32Array(size * size) : undefined;
  for (let row = 0; row < size; row++) {
    const y = 1 - ((row + 0.5) / size) * 2;
    for (let col = 0; col < size; col++) {
      const x = ((col + 0.5) / size) * 2 - 1;
      const v = fn(x, y);
      const i = row * size + col;
      rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = v;
      if (height && shape.height) height[i] = shape.height(x, y);
    }
  }
  return { size, rgb, alpha, height, shell: shape.shell, extrude: shape.extrude };
}

/**
 * True when the picture sits on a light, opaque background (a dark logo on white, a document scan…).
 * Sand is light on black, so such pictures read better inverted: the subject becomes the sand.
 */
export function shouldInvert(pic: Picture): boolean {
  const { size, rgb, alpha } = pic;
  const band = Math.max(1, Math.round(size * 0.04));
  let total = 0;
  let opaque = 0;
  let lumSum = 0;
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (row >= band && row < size - band && col >= band && col < size - band) continue;
      const i = row * size + col;
      total++;
      if (alpha[i] < 0.9) continue;
      opaque++;
      lumSum += (0.2126 * rgb[i * 3] + 0.7152 * rgb[i * 3 + 1] + 0.0722 * rgb[i * 3 + 2]) / alpha[i];
    }
  }
  return opaque / total > 0.85 && lumSum / opaque > 0.6;
}

/** A copy with light and dark swapped inside the covered area; transparent areas stay empty. */
export function invertPicture(pic: Picture): Picture {
  const rgb = new Float32Array(pic.rgb.length);
  for (let i = 0; i < pic.alpha.length; i++) {
    const a = pic.alpha[i];
    for (let c = 0; c < 3; c++) rgb[i * 3 + c] = a - pic.rgb[i * 3 + c]; // rgb is premultiplied by alpha
  }
  return { ...pic, rgb };
}

/** Convert square RGBA bytes (e.g. from canvas getImageData) to a Picture. */
export function fromRGBA(data: Uint8ClampedArray | Uint8Array, width: number, height: number): Picture {
  if (width !== height) throw new Error(`fromRGBA needs a square image, got ${width}x${height}`);
  if (data.length !== width * height * 4) throw new Error(`fromRGBA expected ${width * height * 4} bytes, got ${data.length}`);
  const size = width;
  const rgb = new Float32Array(size * size * 3);
  const alpha = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const a = data[i * 4 + 3] / 255;
    alpha[i] = a;
    for (let c = 0; c < 3; c++) rgb[i * 3 + c] = (data[i * 4 + c] / 255) * a;
  }
  return { size, rgb, alpha };
}
