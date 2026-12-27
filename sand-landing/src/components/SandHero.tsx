"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SandRenderer, type FrameState } from "@/lib/sand/renderer";
import { dustCloud, sampleCloud, type Cloud } from "@/lib/sand/sample";
import { loadPicture, pictureThumbnail, type PictureSource } from "@/lib/sand/sources";
import { sceneFor, type Playhead } from "@/lib/sand/timeline";
import { chooseImageFiles, MAX_PICTURES } from "@/lib/sand/upload";
import { addUserItems, removeItem, type GalleryItem } from "@/lib/sand/gallery";
import { dragAxis, stepAxis, type Axis } from "@/lib/sand/spin";
import { smoothstep } from "@/lib/sand/easing";
import styles from "./SandHero.module.css";

export type { PictureSource };

export interface SandHeroProps {
  /** Pictures the sand cycles through. Defaults to the built-in taiji, orb and ripple. */
  pictures?: PictureSource[];
  /** Number of grains. Defaults to 131,072 on large screens and 65,536 on small ones. */
  grains?: number;
  /** Seconds each picture holds. */
  hold?: number;
  /** Seconds the sand takes to fly to the next picture. */
  travel?: number;
  /** How hard the sand blows off the far side (0 turns it off). */
  wind?: number;
  /** How much of the sand is drifting away at any moment, 0 to 1. */
  drift?: number;
  /** Direction the sand blows, in degrees: 0 is right, 90 is up. */
  windAngle?: number;
  /** How deep the 3D shapes are: 0 is flat, 1 is the natural shape, up to 2 exaggerates it. */
  depth?: number;
  /** How far the sand turns on its own to show its depth, 0 to 1. */
  sway?: number;
  /**
   * Where the picture sits. "auto" moves it right on wide screens and up on tall ones,
   * leaving the lower left for a headline. "center" keeps it in the middle.
   */
  placement?: "auto" | "center";
  /**
   * Show the picture rail at the bottom: numbered thumbnails to jump between pictures, and a "+"
   * tile (plus drag and drop) for visitors to add their own. Their files never leave the browser.
   */
  controls?: boolean;
  className?: string;
  /** Describes the animation for screen readers. */
  label?: string;
}

interface Entry {
  cloud: Cloud;
  thumb: string;
}

interface RailState {
  thumbs: { src: string; user: boolean }[];
  current: number;
}

/** What the effect exposes to the React side. */
interface Engine {
  setBase(sources: PictureSource[]): Promise<number>;
  add(sources: PictureSource[]): Promise<number>;
  goTo(index: number): void;
  remove(index: number): void;
}

const DEFAULT_PICTURES: PictureSource[] = ["taiji", "orb", "ripple"];
const RASTER = 320;

const yieldToBrowser = () => new Promise<void>((r) => setTimeout(r, 0));

export default function SandHero({
  pictures = DEFAULT_PICTURES,
  grains,
  hold = 4.5,
  travel = 2.6,
  wind = 1.25,
  windAngle = 12,
  drift = 0.8,
  depth = 1.3,
  sway = 0.7,
  placement = "auto",
  controls = false,
  className,
  label = "Glowing sand forming pictures, drifting away and gathering into the next",
}: SandHeroProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const [failed, setFailed] = useState(false);
  const [rail, setRail] = useState<RailState>({ thumbs: [], current: 0 });
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);

  // Pictures are compared by content, so a new array with the same pictures changes nothing.
  const picturesKey = JSON.stringify(pictures);
  const picturesRef = useRef<PictureSource[]>(pictures);
  // Timing and wind can change live without rebuilding the sand.
  const settings = useRef({ hold, travel, wind, windAngle, placement, sway, drift });
  useEffect(() => {
    settings.current = { hold, travel, wind, windAngle, placement, sway, drift };
  }, [hold, travel, wind, windAngle, placement, sway, drift]);

  // ------------------------------------------------------------------------------------------
  // The engine: renderer, clock, pictures, input. Rebuilt only when the grain count or depth changes.
  // ------------------------------------------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    const count = Math.max(1024, Math.floor(grains ?? (small ? 65536 : 131072)));

    let disposed = false;
    // (cast so TypeScript does not narrow it to null: it is assigned inside callbacks)
    let renderer = null as SandRenderer | null;
    const dust = dustCloud(count, 4242);
    let items: GalleryItem<Entry>[] = [];
    /** Clouds on the GPU: the pictures, then the dust, then the bridge the sand last left from. */
    let gpu: Cloud[] = [];
    let playhead: Playhead = { from: 0, to: 0, start: 0 };
    let flights = 0;
    let reported = -1;
    let raf = 0;
    let onScreen = true;
    let time = 0;
    let last = performance.now();
    let seedCounter = 0;

    // pointer, in clip space, and the push it leaves behind
    const pointer = { x: 9, y: 9, vx: 0, vy: 0, inside: false };
    // camera: a slow sway, parallax toward the pointer, and free spin (left-right) and tilt (up-down) you can throw
    const cam = {
      spin: { angle: 0, vel: 0 } as Axis,
      tilt: { angle: 0, vel: 0 } as Axis,
      parallaxX: 0, parallaxY: 0,
      dragging: false, lastX: 0, lastY: 0, lastT: 0,
    };

    const makeRenderer = (): boolean => {
      try {
        renderer = new SandRenderer(canvas);
        return true;
      } catch (err) {
        console.warn("[SandHero]", err);
        setFailed(true);
        return false;
      }
    };

    const running = () => onScreen && !document.hidden && !reduceMotion.matches && !disposed;

    const currentScene = () => {
      const s = settings.current;
      return sceneFor(time, playhead, { hold: s.hold, travel: s.travel, pictures: Math.max(1, items.length) });
    };

    const report = (force = false) => {
      const { scene } = currentScene();
      const cur = scene.to < items.length ? scene.to : playhead.to;
      if (!force && cur === reported) return;
      reported = cur;
      setRail({ thumbs: items.map((i) => ({ src: i.value.thumb, user: i.user })), current: cur });
    };

    const drawFrame = (dt: number) => {
      if (!renderer || renderer.cloudCount === 0) return;
      const s = settings.current;
      const still = reduceMotion.matches;

      let from = 0, to = 0, progress = 0, seed = 3;
      const { scene, step } = currentScene();
      if (still) {
        from = to = scene.to; // a still picture with no drift: show where the sand is heading
      } else {
        ({ from, to, progress } = scene);
        seed = 17 + ((step + flights * 13) % 997) * 31;
      }
      report();

      // ---- camera ----
      const k = 1 - Math.exp(-dt * 3);
      const tx = pointer.inside ? pointer.x : 0;
      const ty = pointer.inside ? pointer.y : 0;
      cam.parallaxX += (tx - cam.parallaxX) * k;
      cam.parallaxY += (ty - cam.parallaxY) * k;
      if (!cam.dragging) {
        // a thrown spin or tilt carries on, slows, then comes to rest facing forward
        cam.spin = stepAxis(cam.spin, dt);
        cam.tilt = stepAxis(cam.tilt, dt);
      }
      const decay = Math.exp(-dt * 4);
      pointer.vx *= decay;
      pointer.vy *= decay;

      const angle = (s.windAngle * Math.PI) / 180;
      const wx = Math.cos(angle);
      const wy = Math.sin(angle);

      // Room for a headline: shift right on wide screens, up on tall ones.
      let offset: [number, number] = [0, 0];
      if (s.placement === "auto") {
        const rect = canvas.getBoundingClientRect();
        const aspect = rect.width / Math.max(1, rect.height);
        if (aspect > 1.15) offset = [Math.min(0.85, 0.75 * (aspect - 1)), 0.05];
        else if (aspect < 0.9) offset = [0, Math.min(0.55, 0.7 * (1 / aspect - 1))];
      }

      const frame: FrameState = {
        offset,
        time,
        from,
        to,
        progress,
        seed,
        yaw: (still ? 0 : 0.75 * s.sway * Math.sin(time * 0.16)) + cam.parallaxX * 0.25 + cam.spin.angle,
        pitch: (still ? 0 : 0.28 * s.sway * Math.sin(time * 0.11 + 1)) - cam.parallaxY * 0.15 + cam.tilt.angle,
        pointer: [pointer.x, pointer.y, pointer.vx, pointer.vy],
        line: [wx * 0.04, wy * 0.04, wx, wy],
        wind: [wx, wy, still ? 0 : Math.max(0, s.wind)],
        drift: s.drift,
        fade: still ? 1 : smoothstep(0, 1.2, time),
      };
      renderer.render(frame);
    };

    const resize = () => {
      if (!renderer) return;
      const rect = wrap.getBoundingClientRect();
      renderer.resize(rect.width, rect.height, Math.min(window.devicePixelRatio || 1, 2));
      if (!running()) drawFrame(0);
    };

    const loop = (now: number) => {
      raf = 0;
      if (!running()) return;
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      time += dt;
      drawFrame(dt);
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      if (raf || !running() || !renderer) return;
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };
    const refresh = () => {
      if (running()) start();
      else {
        stop();
        drawFrame(0);
      }
    };

    // ---- pictures ----
    const build = async (sources: PictureSource[]): Promise<Entry[]> => {
      const out: Entry[] = [];
      for (const src of sources) {
        try {
          const pic = await loadPicture(src, RASTER);
          if (disposed) return [];
          out.push({ cloud: sampleCloud(pic, count, { seed: 101 + ++seedCounter * 7919, depth }), thumb: pictureThumbnail(pic) });
        } catch (err) {
          console.warn("[SandHero] skipped a picture:", err);
        }
        await yieldToBrowser();
        if (disposed) return [];
      }
      return out;
    };

    /** Swap in a new set of pictures and fly the sand from whatever is on screen to picture `to`. */
    const flyTo = (nextItems: GalleryItem<Entry>[], to: number) => {
      let bridge = dust;
      if (gpu.length) {
        const { scene } = currentScene();
        bridge = gpu[scene.progress < 0.5 ? scene.from : scene.to] ?? dust;
      }
      items = nextItems;
      gpu = [...items.map((i) => i.value.cloud), dust, bridge];
      playhead = { from: items.length + 1, to, start: time };
      flights++;
      renderer?.setClouds(gpu);
      report(true);
      refresh();
    };

    let baseRun = 0;
    const engine: Engine = {
      async setBase(sources) {
        const run = ++baseRun;
        const built = await build(sources);
        if (disposed || run !== baseRun || !built.length) return built.length;
        const users = items.filter((i) => i.user);
        flyTo([...built.map((value) => ({ value, user: false })), ...users], 0);
        return built.length;
      },
      async add(sources) {
        const built = await build(sources);
        if (disposed || !built.length) return built.length;
        const { items: next, first } = addUserItems(items, built, MAX_PICTURES);
        flyTo(next, first);
        return built.length;
      },
      goTo(index) {
        if (index < 0 || index >= items.length) return;
        flyTo(items, index);
      },
      remove(index) {
        if (!items[index]?.user) return;
        const { scene } = currentScene();
        const cur = scene.to < items.length ? scene.to : playhead.to;
        const { items: next, current } = removeItem(items, index, cur);
        flyTo(next, current);
      },
    };

    // ---- input ----
    const toClip = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return [((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2];
    };
    let lastMove = 0;
    const onMove = (e: PointerEvent) => {
      const [x, y] = toClip(e);
      const now = performance.now();
      const dt = Math.max(0.008, (now - lastMove) / 1000);
      if (pointer.inside && now - lastMove < 200) {
        const vx = Math.max(-6, Math.min(6, (x - pointer.x) / dt));
        const vy = Math.max(-6, Math.min(6, (y - pointer.y) / dt));
        pointer.vx += (vx - pointer.vx) * 0.5;
        pointer.vy += (vy - pointer.vy) * 0.5;
      }
      pointer.x = x;
      pointer.y = y;
      pointer.inside = true;
      lastMove = now;
      if (cam.dragging) {
        // dragging turns the sand freely in both directions, all the way round
        const dts = (now - cam.lastT) / 1000;
        cam.spin = dragAxis(cam.spin, (e.clientX - cam.lastX) * 0.011, dts);
        cam.tilt = dragAxis(cam.tilt, (e.clientY - cam.lastY) * 0.011, dts);
        cam.lastX = e.clientX;
        cam.lastY = e.clientY;
        cam.lastT = now;
      }
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      cam.dragging = true;
      cam.spin = { angle: cam.spin.angle, vel: 0 };
      cam.tilt = { angle: cam.tilt.angle, vel: 0 };
      cam.lastX = e.clientX;
      cam.lastY = e.clientY;
      cam.lastT = performance.now();
      canvas.setPointerCapture(e.pointerId);
    };
    const onUp = (e: PointerEvent) => {
      // a drag that stopped before letting go should not fling
      if (performance.now() - cam.lastT > 120) {
        cam.spin = { angle: cam.spin.angle, vel: 0 };
        cam.tilt = { angle: cam.tilt.angle, vel: 0 };
      }
      cam.dragging = false;
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    };
    const onLeave = () => {
      pointer.inside = false;
    };

    // ---- context loss: drop everything GPU-side and rebuild when the browser gives it back ----
    const onLost = (e: Event) => {
      e.preventDefault();
      stop();
      renderer = null;
    };
    const onRestored = () => {
      if (disposed || !makeRenderer() || !renderer) return;
      renderer.setClouds(gpu);
      resize();
      refresh();
    };

    const io = new IntersectionObserver((entries) => {
      onScreen = entries.some((en) => en.isIntersecting);
      refresh();
    });
    const ro = new ResizeObserver(resize);

    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("pointerleave", onLeave);
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    document.addEventListener("visibilitychange", refresh);
    reduceMotion.addEventListener("change", refresh);

    (async () => {
      if (!makeRenderer()) return;
      io.observe(wrap);
      ro.observe(wrap);
      resize();
      const loaded = await engine.setBase(picturesRef.current);
      if (disposed) return;
      if (!loaded) {
        setFailed(true);
        return;
      }
      engineRef.current = engine;
      if (process.env.NODE_ENV !== "production") {
        // Development only: jump to a moment, e.g. __sandDebug.seek(12), to check pictures and transitions.
        (window as unknown as { __sandDebug?: object }).__sandDebug = {
          seek: (t: number) => {
            time = t;
            drawFrame(0);
          },
          get time() {
            return time;
          },
        };
      }
    })();

    return () => {
      disposed = true;
      engineRef.current = null;
      stop();
      io.disconnect();
      ro.disconnect();
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      document.removeEventListener("visibilitychange", refresh);
      reduceMotion.removeEventListener("change", refresh);
      renderer?.dispose();
      renderer = null;
    };
  }, [grains, depth]);

  // New pictures from the parent: rebuild the built-in part of the rail (visitor pictures stay).
  useEffect(() => {
    const next = JSON.parse(picturesKey) as PictureSource[];
    picturesRef.current = next;
    void engineRef.current?.setBase(next);
  }, [picturesKey]);

  // ------------------------------------------------------------------------------------------
  // Visitor pictures: read in the browser through a temporary object URL, never uploaded.
  // ------------------------------------------------------------------------------------------
  const addFiles = useCallback(async (list: FileList | File[]) => {
    const { accepted, skipped } = chooseImageFiles(Array.from(list));
    const note = skipped.length ? `Skipped ${skipped.map((s) => `${s.name} (${s.reason})`).join(", ")}.` : "";
    if (!accepted.length) {
      setStatus(note || "Nothing to use.");
      return;
    }
    const engine = engineRef.current;
    if (!engine) {
      setStatus("The sand is still loading, try again in a moment.");
      return;
    }
    setBusy(true);
    setStatus(`Turning ${accepted.length === 1 ? "your picture" : `${accepted.length} pictures`} into sand…`);
    const urls = accepted.map((f) => URL.createObjectURL(f));
    try {
      const loaded = await engine.add(urls.map((image) => ({ image })));
      if (!loaded) setStatus(`Could not read ${accepted.length === 1 ? "that picture" : "those pictures"}. ${note}`.trim());
      else if (loaded < accepted.length) setStatus(`Some pictures could not be read. ${note}`.trim());
      else setStatus(note);
    } finally {
      urls.forEach((u) => URL.revokeObjectURL(u)); // the sand keeps its own copy; the file is no longer needed
      setBusy(false);
    }
  }, []);

  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes("Files");
  const dropProps = controls
    ? {
        onDragEnter: (e: React.DragEvent) => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          dragDepth.current++;
          setDragging(true);
        },
        onDragOver: (e: React.DragEvent) => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        },
        onDragLeave: () => {
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (!dragDepth.current) setDragging(false);
        },
        onDrop: (e: React.DragEvent) => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          dragDepth.current = 0;
          setDragging(false);
          void addFiles(e.dataTransfer.files);
        },
      }
    : {};

  const userCount = rail.thumbs.filter((t) => t.user).length;

  return (
    <div
      ref={wrapRef}
      className={`${styles.wrap} ${failed ? styles.fallback : ""} ${className ?? ""}`}
      {...dropProps}
    >
      <canvas ref={canvasRef} className={styles.canvas} role="img" aria-label={label} />

      {controls && !failed && (
        <>
          {dragging && (
            <div className={styles.dropzone} aria-hidden="true">
              <span>Drop to turn it into sand</span>
            </div>
          )}
          <div className={styles.dock}>
            {status && (
              <p className={styles.status} role="status">
                {status}
              </p>
            )}
            <nav className={styles.rail} aria-label="Pictures">
              {rail.thumbs.map((t, i) => (
                <div key={`${i}-${t.src.length}`} className={styles.slot}>
                  <button
                    type="button"
                    className={`${styles.tile} ${i === rail.current ? styles.on : ""}`}
                    aria-label={`Picture ${i + 1}${t.user ? " (yours)" : ""}`}
                    aria-pressed={i === rail.current}
                    onClick={() => {
                      setStatus("");
                      engineRef.current?.goTo(i);
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- a generated data URL, nothing to optimise */}
                    <img src={t.src} alt="" draggable={false} />
                  </button>
                  {t.user && (
                    <button
                      type="button"
                      className={styles.remove}
                      aria-label={`Remove picture ${i + 1}`}
                      onClick={() => engineRef.current?.remove(i)}
                    >
                      ×
                    </button>
                  )}
                  <span className={styles.num} aria-hidden="true">
                    {i + 1}
                  </span>
                </div>
              ))}
              <div className={styles.slot}>
                <button
                  type="button"
                  className={`${styles.tile} ${styles.add}`}
                  disabled={busy || rail.thumbs.length === 0}
                  aria-label={`Add your own pictures (up to ${MAX_PICTURES}, they stay on your device)`}
                  title={userCount >= MAX_PICTURES ? "Adding more replaces your oldest picture" : "Add your own pictures"}
                  onClick={() => fileRef.current?.click()}
                >
                  {busy ? <span className={styles.spinner} /> : "+"}
                </button>
                <span className={styles.num} aria-hidden="true">
                  &nbsp;
                </span>
              </div>
            </nav>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files?.length) void addFiles(e.target.files);
                e.target.value = ""; // allow picking the same file again
              }}
            />
          </div>
        </>
      )}
    </div>
  );
}
