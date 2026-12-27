# Grain — sand hero landing page

A Next.js landing page whose hero is a WebGL2 cloud of ~131k glowing grains. The grains form a picture,
one side of it drifts away on the wind and re-forms, then everything gathers into the next picture.
Inspired by the effect in Gather 聚 by DAO; this is an independent implementation (no code copied).

```powershell
npm install
npm run dev      # http://localhost:3000
npm test         # unit tests for the sand logic
npm run build
```

## Use it on another site

Copy two things into your Next.js app:

- `src/lib/sand/` (the engine: no dependencies)
- `src/components/SandHero.tsx` and `SandHero.module.css`

Then put it in a sized container:

```tsx
import SandHero from "@/components/SandHero";

<section style={{ position: "relative", height: "100svh" }}>
  <SandHero pictures={["taiji", { image: "/logo.png" }, { text: "ACME" }]} />
</section>
```

### Props

| prop | default | what it does |
| --- | --- | --- |
| `pictures` | `["taiji","orb","ripple"]` | Built-ins, `{ image: "/path.png" }` (transparent areas stay empty; other domains need CORS; add `invert: true/false` to override the automatic dark-on-white inversion) or `{ text: "WORD" }` |
| `grains` | 131,072 (65,536 on small screens) | Number of grains |
| `hold` / `travel` | 4.5 s / 2.6 s | How long each picture holds, and how long the sand flies between pictures |
| `wind` / `windAngle` | 1.25 / 12° | How hard the far side blows away (0 turns it off) and which way it goes (0° = right) |
| `drift` | 0.8 | How much of the sand is blowing away at any moment (0 to 1): higher reaches further into the picture and keeps more grains in the air |
| `depth` | 1.3 | How deep the 3D shapes are (0 flat, 1 natural, 2 exaggerated). Orb is a full sphere, taiji a domed lens, ripple real ridges, words have thickness; images get depth from brightness |
| `sway` | 0.7 | How far the sand turns on its own to show its depth (0 to 1) |
| `placement` | `"auto"` | `"auto"` moves the picture right on wide screens and up on tall ones; `"center"` keeps it centered |
| `controls` | `false` | Shows the picture rail at the bottom: numbered thumbnails to jump between pictures, and a "+" tile (plus drag and drop) so visitors can add up to 4 of their own. Files are read in the browser and never uploaded; dark-on-white images are inverted automatically |

Interaction: move the pointer through the sand to push it; drag sideways to spin it all the way round (throw it and it keeps spinning, then settles facing forward).
Behaviour: pauses when off screen or in a background tab, holds a still picture for `prefers-reduced-motion`,
shows a soft gradient if WebGL2 is unavailable, and rebuilds if the GPU context is lost.

## How it works

1. **Picture → grains** (`sample.ts`): each pixel gets a weight from its brightness plus its edge strength;
   grains are placed by systematic resampling, given depth from brightness, then shuffled so grain *i* of
   one picture pairs with a random place in the next.
2. **One vertex shader moves every grain** (`shaders.ts`): eased, staggered flight between pictures with an
   outward throw; a ragged drift line past which each grain loops through leaving and re-forming; breathing;
   pointer push in screen space. Additive blending makes overlapping grains glow.
3. **Timeline** (`timeline.ts`): intro from dust, then hold → travel → hold, looping.

## Windows note

This machine's Application Control policy blocks Next's native compiler, so `dev`/`build` use webpack
with the official WebAssembly compiler (`@next/swc-wasm-nodejs`); `scripts/ensure-swc-wasm.mjs`
(run on `postinstall`) puts it where Next looks. On machines without that policy you can drop
`--webpack` and that package.
