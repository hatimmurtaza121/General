export interface TimelineOptions {
  /** Seconds each picture holds still (the sand still drifts off one side). */
  hold: number;
  /** Seconds the sand takes to travel to the next picture. */
  travel: number;
  pictures: number;
}

export interface Scene {
  from: number;
  to: number;
  /** 0..1 through the travel; 0 while holding. */
  progress: number;
}

/**
 * A one-off flight from any cloud (the starting dust, or whatever was on screen when new pictures
 * arrived) to picture `to`, starting at `start`; after it the usual loop carries on from `to`.
 */
export interface Playhead {
  from: number;
  to: number;
  start: number;
}

export function sceneFor(time: number, ph: Playhead, opts: TimelineOptions): { scene: Scene; step: number } {
  const t = time - ph.start;
  if (t < 0) return { scene: { from: ph.from, to: ph.from, progress: 0 }, step: 0 };
  if (t < opts.travel) return { scene: { from: ph.from, to: ph.to, progress: t / opts.travel }, step: 0 };
  const u = t - opts.travel;
  const n = Math.max(1, opts.pictures);
  const s = sceneAt(u, opts);
  return {
    scene: { from: (s.from + ph.to) % n, to: (s.to + ph.to) % n, progress: s.progress },
    step: 1 + Math.floor(u / (opts.hold + opts.travel)),
  };
}

/** Which pictures are on screen at time t (seconds): hold, travel, hold, travel… looping. */
export function sceneAt(t: number, { hold, travel, pictures }: TimelineOptions): Scene {
  if (pictures <= 1 || t < 0) return { from: 0, to: 0, progress: 0 };
  const period = hold + travel;
  const k = Math.floor(t / period);
  const local = t - k * period;
  const from = k % pictures;
  if (local < hold) return { from, to: from, progress: 0 };
  return { from, to: (k + 1) % pictures, progress: (local - hold) / travel };
}
