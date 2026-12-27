/** Which dropped or picked files can become sand. Pure, so it can be tested without a browser. */

export const MAX_PICTURES = 4;
export const MAX_BYTES = 20 * 1024 * 1024;

/** Raster formats every modern browser decodes. SVG is left out: it has no fixed size and can carry scripts. */
const ALLOWED = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif", "image/bmp"]);

export interface FileLike {
  name: string;
  type: string;
  size: number;
}

export interface Choice<T extends FileLike> {
  accepted: T[];
  skipped: { name: string; reason: string }[];
}

export function chooseImageFiles<T extends FileLike>(
  files: Iterable<T>,
  { max = MAX_PICTURES, maxBytes = MAX_BYTES } = {},
): Choice<T> {
  const accepted: T[] = [];
  const skipped: { name: string; reason: string }[] = [];
  for (const file of files) {
    if (file.type === "image/svg+xml") skipped.push({ name: file.name, reason: "SVG is not supported, use PNG" });
    else if (!ALLOWED.has(file.type)) skipped.push({ name: file.name, reason: "not an image" });
    else if (file.size > maxBytes) skipped.push({ name: file.name, reason: `too big (max ${Math.round(maxBytes / 1048576)} MB)` });
    else if (accepted.length >= max) skipped.push({ name: file.name, reason: "only four pictures at a time" });
    else accepted.push(file);
  }
  return { accepted, skipped };
}
