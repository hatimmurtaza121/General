import { describe, expect, it } from "vitest";
import { createRng, shuffleInPlace } from "./rng";
import { clamp01, smoothstep, ease } from "./easing";
import { taiji, orb, ripple, taijiHeight, orbHeight, rippleHeight } from "./pictures";
import { rasterize, fromRGBA, type Picture } from "./picture";
import { sampleCloud, dustCloud } from "./sample";
import { sceneAt, sceneFor } from "./timeline";
import { shouldInvert, invertPicture } from "./picture";
import { chooseImageFiles } from "./upload";
import { addUserItems, removeItem, settleAngle } from "./gallery";
import { dragAxis, stepAxis, type Axis } from "./spin";
import { identity, multiply, perspective, rotateX, rotateY, translate, transformPoint } from "./mat4";

describe("rng", () => {
  it("is deterministic for the same seed and stays in [0, 1)", () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 1000; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it("gives different streams for different seeds", () => {
    const a = createRng(1);
    const b = createRng(2);
    const same = Array.from({ length: 20 }, () => a() === b()).filter(Boolean).length;
    expect(same).toBeLessThan(3);
  });

  it("shuffleInPlace produces a permutation", () => {
    const arr = Array.from({ length: 500 }, (_, i) => i);
    shuffleInPlace(arr.length, createRng(7), (i, j) => {
      const t = arr[i];
      arr[i] = arr[j];
      arr[j] = t;
    });
    expect([...arr].sort((x, y) => x - y)).toEqual(Array.from({ length: 500 }, (_, i) => i));
    // and it actually moved things
    const fixed = arr.filter((v, i) => v === i).length;
    expect(fixed).toBeLessThan(20);
  });
});

describe("easing", () => {
  it("clamps", () => {
    expect(clamp01(-1)).toBe(0);
    expect(clamp01(2)).toBe(1);
    expect(clamp01(0.3)).toBe(0.3);
  });

  it("ease and smoothstep hit their ends and are monotonic", () => {
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(smoothstep(0, 1, 0)).toBe(0);
    expect(smoothstep(0, 1, 1)).toBe(1);
    let prevE = -1;
    let prevS = -1;
    for (let t = 0; t <= 1.0001; t += 0.01) {
      const e = ease(t);
      const s = smoothstep(0, 1, t);
      expect(e).toBeGreaterThanOrEqual(prevE);
      expect(s).toBeGreaterThanOrEqual(prevS);
      prevE = e;
      prevS = s;
    }
    expect(ease(-5)).toBe(0);
    expect(ease(5)).toBe(1);
  });
});

describe("procedural pictures", () => {
  // x, y in [-1, 1]; y points up.
  it("taiji: left body light, right body dark, dots inverted, outside empty", () => {
    expect(taiji(-0.45, 0)).toBeGreaterThan(0.7);
    expect(taiji(0.45, 0)).toBeLessThan(0.15);
    // upper fish (light) has a dark eye; lower fish (dark) has a light eye
    expect(taiji(0, 0.4)).toBeLessThan(0.15);
    expect(taiji(0, -0.4)).toBeGreaterThan(0.7);
    // the light fish's head bulges into the right half at the top
    expect(taiji(0.2, 0.4 + 0.25)).toBeGreaterThan(0.7);
    // and the dark fish's head bulges into the left half at the bottom
    expect(taiji(-0.2, -0.4 - 0.25)).toBeLessThan(0.15);
    expect(taiji(0.99, 0.99)).toBe(0);
  });

  it("taiji has a visible rim around the dark half", () => {
    expect(taiji(0.8, 0)).toBeGreaterThan(0.5);
  });

  it("orb is lit and bounded", () => {
    expect(orb(-0.2, 0.2)).toBeGreaterThan(orb(0.4, -0.4));
    expect(orb(0.99, 0.99)).toBe(0);
  });

  it("ripple is bounded and not flat", () => {
    expect(ripple(0.99, 0.99)).toBe(0);
    const values = new Set<number>();
    for (let r = 0; r < 0.8; r += 0.02) values.add(Math.round(ripple(r, 0) * 10));
    expect(values.size).toBeGreaterThan(3);
  });

  it("all procedural pictures stay within [0, 1]", () => {
    for (const fn of [taiji, orb, ripple]) {
      for (let y = -1; y <= 1; y += 0.05) {
        for (let x = -1; x <= 1; x += 0.05) {
          const v = fn(x, y);
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

describe("picture grids", () => {
  it("rasterize keeps y pointing up (row 0 is the top)", () => {
    const pic = rasterize((x, y) => (y > 0 ? 1 : 0), 8);
    expect(pic.size).toBe(8);
    expect(pic.rgb.length).toBe(8 * 8 * 3);
    expect(pic.rgb[0]).toBe(1); // top-left
    expect(pic.rgb[(7 * 8) * 3]).toBe(0); // bottom-left
    expect(pic.alpha[0]).toBe(1);
  });

  it("fromRGBA converts bytes and premultiplies by alpha", () => {
    const data = new Uint8ClampedArray([
      255, 0, 0, 255, 255, 255, 255, 0,
      0, 0, 0, 255, 0, 0, 0, 255,
    ]);
    const pic = fromRGBA(data, 2, 2);
    expect(pic.size).toBe(2);
    expect(Array.from(pic.rgb.slice(0, 3))).toEqual([1, 0, 0]);
    expect(Array.from(pic.rgb.slice(3, 6))).toEqual([0, 0, 0]);
    expect(pic.alpha[1]).toBe(0);
  });

  it("fromRGBA rejects non-square or mis-sized input", () => {
    expect(() => fromRGBA(new Uint8ClampedArray(4 * 6), 2, 3)).toThrow();
    expect(() => fromRGBA(new Uint8ClampedArray(5), 1, 1)).toThrow();
  });
});

describe("sampleCloud", () => {
  const pic: Picture = rasterize(taiji, 128);

  it("returns exactly the requested number of grains", () => {
    const cloud = sampleCloud(pic, 5000, { seed: 3 });
    expect(cloud.count).toBe(5000);
    expect(cloud.positions.length).toBe(5000 * 3);
    expect(cloud.colors.length).toBe(5000 * 3);
  });

  it("keeps every grain inside the picture square", () => {
    const cloud = sampleCloud(pic, 5000, { seed: 3 });
    for (let i = 0; i < cloud.count; i++) {
      expect(Math.abs(cloud.positions[i * 3])).toBeLessThanOrEqual(1);
      expect(Math.abs(cloud.positions[i * 3 + 1])).toBeLessThanOrEqual(1);
      expect(Math.abs(cloud.positions[i * 3 + 2])).toBeLessThanOrEqual(1);
      for (let c = 0; c < 3; c++) {
        expect(cloud.colors[i * 3 + c]).toBeGreaterThanOrEqual(0);
        expect(cloud.colors[i * 3 + c]).toBeLessThanOrEqual(1);
      }
    }
  });

  it("puts far more grains on bright parts than dark parts", () => {
    const cloud = sampleCloud(pic, 20000, { seed: 5 });
    let light = 0;
    let dark = 0;
    for (let i = 0; i < cloud.count; i++) {
      const x = cloud.positions[i * 3];
      const y = cloud.positions[i * 3 + 1];
      // a band where each half is pure: clear of the rim, the fish heads and the eyes
      if (Math.abs(y) > 0.2 || Math.abs(x) < 0.4 || Math.abs(x) > 0.7) continue;
      if (x < 0) light++;
      else dark++;
    }
    expect(light).toBeGreaterThan(dark * 4);
  });

  it("puts nothing in empty, transparent areas", () => {
    const half = rasterize((x) => (x < 0 ? 1 : 0), 64);
    for (let i = 0; i < half.alpha.length; i++) {
      if (i % 64 >= 32) half.alpha[i] = 0; // right half transparent
    }
    const cloud = sampleCloud(half, 3000, { seed: 1 });
    for (let i = 0; i < cloud.count; i++) expect(cloud.positions[i * 3]).toBeLessThan(0.05);
  });

  it("brighter parts stand nearer the viewer", () => {
    const cloud = sampleCloud(pic, 20000, { seed: 9, depth: 0.4 });
    let zl = 0, nl = 0, zd = 0, nd = 0;
    for (let i = 0; i < cloud.count; i++) {
      const x = cloud.positions[i * 3];
      const y = cloud.positions[i * 3 + 1];
      if (Math.abs(y) > 0.2 || Math.abs(x) < 0.4 || Math.abs(x) > 0.7) continue;
      if (x < 0) { zl += cloud.positions[i * 3 + 2]; nl++; }
      else { zd += cloud.positions[i * 3 + 2]; nd++; }
    }
    expect(nl).toBeGreaterThan(0);
    expect(nd).toBeGreaterThan(0);
    expect(zl / nl).toBeGreaterThan(zd / nd);
  });

  it("is deterministic for a seed", () => {
    const a = sampleCloud(pic, 2000, { seed: 11 });
    const b = sampleCloud(pic, 2000, { seed: 11 });
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
  });

  it("shuffles grain order so index i lands anywhere (random pairing between pictures)", () => {
    const cloud = sampleCloud(pic, 4000, { seed: 4 });
    // in scan order the first grains would all be near the top; shuffled they spread over the picture
    let top = 0;
    for (let i = 0; i < 400; i++) if (cloud.positions[i * 3 + 1] > 0) top++;
    expect(top).toBeGreaterThan(100);
    expect(top).toBeLessThan(300);
  });

  it("still fills the count when the picture is entirely black", () => {
    const black = rasterize(() => 0, 32);
    const cloud = sampleCloud(black, 1000, { seed: 2 });
    expect(cloud.count).toBe(1000);
    expect(Number.isFinite(cloud.positions[0])).toBe(true);
  });
});

describe("3D shapes", () => {
  it("orb height is a sphere: tallest in the middle, zero at the edge and outside", () => {
    expect(orbHeight(0, 0)).toBeCloseTo(0.72, 2);
    expect(orbHeight(0.719, 0)).toBeLessThan(0.05);
    expect(orbHeight(0.9, 0)).toBe(0);
    // on a sphere, h² + r² = R²
    expect(orbHeight(0.3, 0.4) ** 2 + 0.25).toBeCloseTo(0.72 ** 2, 3);
  });

  it("taiji height is a dome with the light fish standing proud of the dark one", () => {
    expect(taijiHeight(0, 0)).toBeGreaterThan(taijiHeight(0.7, 0));
    // same distance from the centre: light (left) is higher than dark (right)
    expect(taijiHeight(-0.45, 0)).toBeGreaterThan(taijiHeight(0.45, 0) + 0.05);
    expect(taijiHeight(0.95, 0.95)).toBe(0);
  });

  it("ripple height makes ridges, not a flat sheet", () => {
    const hs = Array.from({ length: 40 }, (_, k) => rippleHeight((k / 40) * 0.8, 0));
    expect(Math.max(...hs) - Math.min(...hs)).toBeGreaterThan(0.1);
  });

  it("a picture's own height map sets the grains' depth", () => {
    const pic = rasterize(() => 1, 64, { height: (x) => x * 0.5 });
    const cloud = sampleCloud(pic, 4000, { seed: 1, depth: 1 });
    for (let i = 0; i < cloud.count; i++) {
      const x = cloud.positions[i * 3];
      expect(cloud.positions[i * 3 + 2]).toBeCloseTo(x * 0.5, 1);
    }
  });

  it("depth scales the shape, and depth 0 flattens it", () => {
    const pic = rasterize(() => 1, 64, { height: () => 0.6 });
    const deep = sampleCloud(pic, 2000, { seed: 1, depth: 1 });
    const half = sampleCloud(pic, 2000, { seed: 1, depth: 0.5 });
    const flat = sampleCloud(pic, 2000, { seed: 1, depth: 0 });
    expect(deep.positions[2]).toBeCloseTo(0.6, 1);
    expect(half.positions[2]).toBeCloseTo(0.3, 1);
    for (let i = 0; i < flat.count; i++) expect(Math.abs(flat.positions[i * 3 + 2])).toBeLessThan(0.02);
  });

  it("a shell picture puts grains on both the front and the back (a whole sphere, not a bowl)", () => {
    const pic = rasterize(orb, 96, { height: orbHeight, shell: true });
    const cloud = sampleCloud(pic, 6000, { seed: 2, depth: 1 });
    let front = 0;
    let back = 0;
    for (let i = 0; i < cloud.count; i++) {
      const z = cloud.positions[i * 3 + 2];
      if (z > 0.1) front++;
      if (z < -0.1) back++;
    }
    expect(back).toBeGreaterThan(cloud.count * 0.3);
    expect(front).toBeGreaterThan(cloud.count * 0.3);
  });

  it("extrude gives a flat picture thickness, like a solid block", () => {
    const pic = rasterize(() => 1, 64, { height: () => 0, extrude: 0.15 });
    const cloud = sampleCloud(pic, 4000, { seed: 3, depth: 1 });
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < cloud.count; i++) {
      const z = cloud.positions[i * 3 + 2];
      min = Math.min(min, z);
      max = Math.max(max, z);
      expect(Math.abs(z)).toBeLessThanOrEqual(0.17);
    }
    expect(max - min).toBeGreaterThan(0.25);
  });
});

describe("dustCloud", () => {
  it("scatters the requested grains loosely around the picture, faintly", () => {
    const dust = dustCloud(3000, 8);
    expect(dust.count).toBe(3000);
    let outside = 0;
    for (let i = 0; i < dust.count; i++) {
      const r = Math.hypot(dust.positions[i * 3], dust.positions[i * 3 + 1], dust.positions[i * 3 + 2]);
      expect(r).toBeLessThanOrEqual(1.6);
      if (r > 0.9) outside++;
      expect(dust.colors[i * 3]).toBeLessThanOrEqual(0.5);
    }
    expect(outside).toBeGreaterThan(300); // a spread-out haze, not a clump
  });
});

describe("timeline", () => {
  const opts = { hold: 4, travel: 2, pictures: 3 };

  it("holds the first picture at the start", () => {
    expect(sceneAt(0, opts)).toEqual({ from: 0, to: 0, progress: 0 });
    expect(sceneAt(3.9, opts)).toEqual({ from: 0, to: 0, progress: 0 });
  });

  it("travels to the next picture after the hold", () => {
    const s = sceneAt(5, opts);
    expect(s.from).toBe(0);
    expect(s.to).toBe(1);
    expect(s.progress).toBeCloseTo(0.5);
  });

  it("wraps around to the first picture", () => {
    const s = sceneAt(2 * 6 + 5, opts);
    expect(s.from).toBe(2);
    expect(s.to).toBe(0);
    const held = sceneAt(3 * 6 + 1, opts);
    expect(held).toEqual({ from: 0, to: 0, progress: 0 });
  });

  it("never travels with a single picture", () => {
    expect(sceneAt(100, { hold: 4, travel: 2, pictures: 1 })).toEqual({ from: 0, to: 0, progress: 0 });
  });
});

describe("mat4", () => {
  it("identity times a matrix is that matrix", () => {
    const m = translate(1, 2, 3);
    expect(Array.from(multiply(identity(), m))).toEqual(Array.from(m));
  });

  it("perspective + camera puts the origin at the screen centre and in front", () => {
    const vp = multiply(perspective(Math.PI / 4, 1, 0.1, 100), translate(0, 0, -3));
    const [x, y, z, w] = transformPoint(vp, [0, 0, 0]);
    expect(x / w).toBeCloseTo(0);
    expect(y / w).toBeCloseTo(0);
    expect(w).toBeCloseTo(3);
    expect(z / w).toBeGreaterThan(-1);
    expect(z / w).toBeLessThan(1);
  });

  it("nearer points project larger", () => {
    const vp = multiply(perspective(Math.PI / 4, 1, 0.1, 100), translate(0, 0, -3));
    const near = transformPoint(vp, [0.5, 0, 0.5]);
    const far = transformPoint(vp, [0.5, 0, -0.5]);
    expect(near[0] / near[3]).toBeGreaterThan(far[0] / far[3]);
  });

  it("rotations keep length", () => {
    const m = multiply(rotateY(0.7), rotateX(-0.3));
    const [x, y, z] = transformPoint(m, [0.3, 0.4, 0.5]);
    expect(Math.hypot(x, y, z)).toBeCloseTo(Math.hypot(0.3, 0.4, 0.5));
  });
});

// ---- uploads -------------------------------------------------------------------------------

/** Square RGBA test image: `bg` everywhere, `fg` inside a centred circle. Each is [r, g, b, a] in 0..255. */
function disc(size: number, bg: number[], fg: number[]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const inside = Math.hypot(col + 0.5 - size / 2, row + 0.5 - size / 2) < size * 0.3;
      data.set(inside ? fg : bg, (row * size + col) * 4);
    }
  }
  return data;
}

describe("auto-invert for pictures on a light background", () => {
  it("inverts a dark subject on white", () => {
    const pic = fromRGBA(disc(32, [255, 255, 255, 255], [0, 0, 0, 255]), 32, 32);
    expect(shouldInvert(pic)).toBe(true);
  });

  it("leaves a light subject on black alone", () => {
    const pic = fromRGBA(disc(32, [0, 0, 0, 255], [255, 255, 255, 255]), 32, 32);
    expect(shouldInvert(pic)).toBe(false);
  });

  it("leaves a transparent logo alone, even if it is dark", () => {
    const pic = fromRGBA(disc(32, [255, 255, 255, 0], [20, 20, 20, 255]), 32, 32);
    expect(shouldInvert(pic)).toBe(false);
  });

  it("invertPicture swaps light and dark, so the subject becomes the sand", () => {
    const pic = invertPicture(fromRGBA(disc(32, [255, 255, 255, 255], [0, 0, 0, 255]), 32, 32));
    const centre = (16 * 32 + 16) * 3;
    expect(pic.rgb[centre]).toBeCloseTo(1);
    expect(pic.rgb[0]).toBeCloseTo(0);
    const cloud = sampleCloud(pic, 2000, { seed: 1 });
    let inDisc = 0;
    for (let i = 0; i < cloud.count; i++) {
      if (Math.hypot(cloud.positions[i * 3], cloud.positions[i * 3 + 1]) < 0.62) inDisc++;
    }
    expect(inDisc).toBeGreaterThan(cloud.count * 0.9);
  });

  it("invertPicture keeps transparent areas empty and colours inverted", () => {
    const data = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 0, 255, 255, 255, 255, 0, 0, 0, 255]);
    const pic = invertPicture(fromRGBA(data, 2, 2));
    expect(Array.from(pic.rgb.slice(0, 3))).toEqual([0, 1, 1]);
    expect(Array.from(pic.rgb.slice(3, 6))).toEqual([0, 0, 0]);
    expect(pic.alpha[1]).toBe(0);
  });
});

describe("chooseImageFiles", () => {
  const f = (name: string, type: string, size = 1000) => ({ name, type, size });

  it("accepts images and skips everything else with a reason", () => {
    const { accepted, skipped } = chooseImageFiles([f("a.png", "image/png"), f("b.pdf", "application/pdf"), f("c.jpg", "image/jpeg")]);
    expect(accepted.map((x) => x.name)).toEqual(["a.png", "c.jpg"]);
    expect(skipped).toEqual([{ name: "b.pdf", reason: "not an image" }]);
  });

  it("keeps at most four, in order", () => {
    const files = ["1", "2", "3", "4", "5", "6"].map((n) => f(`${n}.png`, "image/png"));
    const { accepted, skipped } = chooseImageFiles(files);
    expect(accepted.map((x) => x.name)).toEqual(["1.png", "2.png", "3.png", "4.png"]);
    expect(skipped.map((s) => s.reason)).toEqual(["only four pictures at a time", "only four pictures at a time"]);
  });

  it("skips files that are too big", () => {
    const { accepted, skipped } = chooseImageFiles([f("huge.png", "image/png", 50 * 1024 * 1024)]);
    expect(accepted).toEqual([]);
    expect(skipped[0].reason).toMatch(/too big/);
  });

  it("skips SVG (can carry scripts and has no fixed size)", () => {
    const { accepted } = chooseImageFiles([f("logo.svg", "image/svg+xml")]);
    expect(accepted).toEqual([]);
  });
});

describe("sceneFor: a one-off flight, then the usual loop", () => {
  const opts = { hold: 4, travel: 2, pictures: 3 };

  it("holds the starting cloud before the flight begins", () => {
    expect(sceneFor(5, { from: 7, to: 0, start: 10 }, opts).scene).toEqual({ from: 7, to: 7, progress: 0 });
  });

  it("flies from the bridge cloud to the target", () => {
    const { scene } = sceneFor(11, { from: 7, to: 0, start: 10 }, opts);
    expect(scene).toEqual({ from: 7, to: 0, progress: 0.5 });
  });

  it("then holds the target and carries on looping from it", () => {
    const ph = { from: 7, to: 2, start: 10 };
    expect(sceneFor(13, ph, opts).scene).toEqual({ from: 2, to: 2, progress: 0 });
    const next = sceneFor(12 + 4 + 1, ph, opts).scene;
    expect(next.from).toBe(2);
    expect(next.to).toBe(0);
    expect(next.progress).toBeCloseTo(0.5);
  });

  it("gives each flight its own step number so grains leave in a new order", () => {
    const ph = { from: 7, to: 0, start: 0 };
    const a = sceneFor(1, ph, opts).step;
    const b = sceneFor(2 + 4 + 1, ph, opts).step;
    const c = sceneFor(2 + 6 + 4 + 1, ph, opts).step;
    expect(new Set([a, b, c]).size).toBe(3);
  });

  it("with one picture it just holds after arriving", () => {
    const ph = { from: 1, to: 0, start: 0 };
    expect(sceneFor(50, ph, { hold: 4, travel: 2, pictures: 1 }).scene).toEqual({ from: 0, to: 0, progress: 0 });
  });
});

describe("picture rail", () => {
  const base = [
    { value: "taiji", user: false },
    { value: "orb", user: false },
  ];

  it("adds visitor pictures at the end and points at the first new one", () => {
    const { items, first, dropped } = addUserItems(base, ["a", "b"]);
    expect(items.map((i) => i.value)).toEqual(["taiji", "orb", "a", "b"]);
    expect(items[2].user).toBe(true);
    expect(first).toBe(2);
    expect(dropped).toEqual([]);
  });

  it("keeps at most four visitor pictures, dropping the oldest", () => {
    const once = addUserItems(base, ["a", "b", "c"]).items;
    const { items, first, dropped } = addUserItems(once, ["d", "e"]);
    expect(items.map((i) => i.value)).toEqual(["taiji", "orb", "c", "d", "e"].slice(0, 2).concat(["b", "c", "d", "e"]));
    expect(dropped).toEqual(["a"]);
    expect(items[first].value).toBe("d");
  });

  it("removing a picture before the current one keeps the same picture on screen", () => {
    const items = addUserItems(base, ["a", "b"]).items;
    const r = removeItem(items, 2, 3);
    expect(r.items.map((i) => i.value)).toEqual(["taiji", "orb", "b"]);
    expect(r.items[r.current].value).toBe("b");
  });

  it("removing the current picture moves on to its neighbour", () => {
    const items = addUserItems(base, ["a"]).items;
    const r = removeItem(items, 2, 2);
    expect(r.items.length).toBe(2);
    expect(r.current).toBe(1);
  });

  it("never removes the last picture", () => {
    const one = [{ value: "taiji", user: false }];
    expect(removeItem(one, 0, 0)).toEqual({ items: one, current: 0 });
  });
});

describe("settleAngle (free spin comes to rest facing forward)", () => {
  it("finds the nearest whole turn", () => {
    expect(settleAngle(0.3)).toBeCloseTo(0);
    expect(settleAngle(6.0)).toBeCloseTo(2 * Math.PI);
    expect(settleAngle(-3.5)).toBeCloseTo(-2 * Math.PI);
    expect(settleAngle(3.0)).toBeCloseTo(0);
  });
});

describe("spin axis (both left-right spin and up-down tilt)", () => {
  const still: Axis = { angle: 0, vel: 0 };

  it("has no limit while dragging: it can go all the way over", () => {
    let a = still;
    for (let i = 0; i < 50; i++) a = dragAxis(a, 0.2, 0.016);
    expect(a.angle).toBeCloseTo(10, 5); // well past a full turn (2π ≈ 6.28)
  });

  it("a flick keeps it turning after release", () => {
    let a = still;
    for (let i = 0; i < 5; i++) a = dragAxis(a, 0.15, 0.016);
    const released = a.angle;
    a = stepAxis(a, 0.1);
    expect(a.vel).toBeGreaterThan(1);
    expect(a.angle).toBeGreaterThan(released + 0.3);
  });

  it("then slows and settles facing forward (a whole number of turns)", () => {
    let a = still;
    for (let i = 0; i < 5; i++) a = dragAxis(a, 0.15, 0.016);
    for (let i = 0; i < 600; i++) a = stepAxis(a, 1 / 60);
    const turns = a.angle / (2 * Math.PI);
    expect(Math.abs(turns - Math.round(turns))).toBeLessThan(0.01);
    expect(Math.abs(a.vel)).toBeLessThan(0.05);
  });

  it("a slow drag left edge-on settles back rather than staying sideways", () => {
    let a: Axis = { angle: Math.PI / 2 - 0.1, vel: 0 };
    for (let i = 0; i < 600; i++) a = stepAxis(a, 1 / 60);
    expect(Math.abs(a.angle)).toBeLessThan(0.05);
  });
});
