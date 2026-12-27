import { settleAngle } from "./gallery";

/** One rotation axis the visitor can drag freely and throw. Used for both spin (left-right) and tilt (up-down). */
export interface Axis {
  /** radians, unbounded */
  angle: number;
  /** radians per second */
  vel: number;
}

const MAX_VEL = 14;
/** How quickly a thrown spin slows (per second). */
const FRICTION = 1.6;
/** Below this speed the axis eases back to facing forward. */
const SETTLE_BELOW = 0.35;
/** How quickly it eases back (per second). */
const SETTLE_RATE = 0.9;

/** Apply one drag movement of `delta` radians that took `dt` seconds. No limit on how far it turns. */
export function dragAxis(a: Axis, delta: number, dt: number): Axis {
  const v = Math.max(-MAX_VEL, Math.min(MAX_VEL, delta / Math.max(0.008, dt)));
  return { angle: a.angle + delta, vel: a.vel + (v - a.vel) * 0.5 };
}

/** Advance a released axis: keep turning, slow down, then come to rest facing forward. */
export function stepAxis(a: Axis, dt: number): Axis {
  let angle = a.angle + a.vel * dt;
  const vel = a.vel * Math.exp(-dt * FRICTION);
  if (Math.abs(vel) < SETTLE_BELOW) angle += (settleAngle(angle) - angle) * (1 - Math.exp(-dt * SETTLE_RATE));
  return { angle, vel };
}
