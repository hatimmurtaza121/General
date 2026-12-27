import { fromRGBA, invertPicture, rasterize, shouldInvert, type Picture, type ShapeOptions } from "./picture";
import { orb, orbHeight, ripple, rippleHeight, taiji, taijiHeight } from "./pictures";

/**
 * What the sand can draw. Plain data (no functions) so a Server Component can pass it as a prop.
 * - "taiji" | "orb" | "ripple": built-in procedural pictures
 * - { image: "/logo.png" }: any image on your site (or a CORS-enabled URL); transparent areas stay empty.
 *   `invert`: "auto" (default) flips light and dark when the picture sits on a light background.
 * - { text: "BRAND" }: a word drawn in light
 */
export type PictureSource =
  | "taiji"
  | "orb"
  | "ripple"
  | { image: string; invert?: boolean | "auto" }
  | { text: string; font?: string };

const builtIns: Record<string, { fn: (x: number, y: number) => number; shape: ShapeOptions }> = {
  taiji: { fn: taiji, shape: { height: taijiHeight } },
  orb: { fn: orb, shape: { height: orbHeight, shell: true } },
  ripple: { fn: ripple, shape: { height: rippleHeight } },
};

/** Thickness given to words, so they read as solid letters when the sand turns. */
const TEXT_THICKNESS = 0.06;

function squareCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("2D canvas is not available");
  return [canvas, ctx];
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load image ${src}`));
    img.src = src;
  });
}

/** A small grey-scale preview of a picture for the rail, as a data URL. Runs in the browser only. */
export function pictureThumbnail(pic: Picture, size = 112): string {
  const [canvas, ctx] = squareCanvas(size);
  const img = ctx.createImageData(size, size);
  const step = pic.size / size;
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const i = Math.floor(row * step) * pic.size + Math.floor(col * step);
      const a = pic.alpha[i];
      const lum = a > 0 ? (0.2126 * pic.rgb[i * 3] + 0.7152 * pic.rgb[i * 3 + 1] + 0.0722 * pic.rgb[i * 3 + 2]) / a : 0;
      const k = (row * size + col) * 4;
      img.data[k] = (pic.rgb[i * 3] / Math.max(a, 1e-3)) * 255;
      img.data[k + 1] = (pic.rgb[i * 3 + 1] / Math.max(a, 1e-3)) * 255;
      img.data[k + 2] = (pic.rgb[i * 3 + 2] / Math.max(a, 1e-3)) * 255;
      img.data[k + 3] = a * 255 * Math.min(1, 0.25 + lum * 1.5);
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

/** Build a square Picture of `size` pixels from a source. Runs in the browser only. */
export async function loadPicture(source: PictureSource, size: number): Promise<Picture> {
  if (typeof source === "string") {
    const spec = builtIns[source];
    if (!spec) throw new Error(`Unknown built-in picture "${source}"`);
    return rasterize(spec.fn, size, spec.shape);
  }

  const [, ctx] = squareCanvas(size);
  const margin = size * 0.1;
  const box = size - margin * 2;

  let invertImage = false;
  if ("image" in source) {
    const img = await loadImage(source.image);
    if (!img.naturalWidth || !img.naturalHeight) throw new Error("The image has no size");
    const scale = Math.min(box / img.naturalWidth, box / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);

    const invert = source.invert ?? "auto";
    if (invert === "auto") {
      // judge the background by the image's own edges (the sand canvas has a transparent margin)
      const [, probe] = squareCanvas(48);
      probe.drawImage(img, 0, 0, 48, 48);
      invertImage = shouldInvert(fromRGBA(probe.getImageData(0, 0, 48, 48).data, 48, 48));
    } else {
      invertImage = invert;
    }
  } else {
    const family = source.font ?? "800 100px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.font = family;
    const measured = ctx.measureText(source.text);
    // words are wide: keep them a little narrower than pictures so they sit clear of nearby text
    const scale = Math.min((box * 0.8) / Math.max(1, measured.width), (box * 0.5) / 100);
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.scale(scale, scale);
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(source.text, 0, 0);
    ctx.restore();
  }

  const data = ctx.getImageData(0, 0, size, size).data; // throws if a cross-origin image has no CORS
  let pic = fromRGBA(data, size, size);
  if (invertImage) pic = invertPicture(pic);
  if ("text" in source) {
    pic.height = new Float32Array(size * size); // flat face…
    pic.extrude = TEXT_THICKNESS; // …with real thickness
  }
  return pic;
}
