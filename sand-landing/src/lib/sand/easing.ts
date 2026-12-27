export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Quintic ease in/out (zero velocity and acceleration at both ends). Mirrored in the vertex shader. */
export function ease(x: number): number {
  const s = clamp01(x);
  return s * s * s * (s * (s * 6 - 15) + 10);
}
