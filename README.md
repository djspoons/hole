# Hole

A browser game, at the prototype stage: steer a hole in the ground around a town and swallow the blocks it is
built from. The hole grows with what it swallows, so bigger things fit as you go.

Like [Snakes](https://github.com/djspoons/snakes): browser only, no server, GPL, single player.

Today this repository holds one prototype, which answers **can the physics of a few thousand blocks be simulated
and drawn in a browser at 60 fps?** The answer, with the numbers, is in
[`research/reports/block-physics-2026-12-12.md`](research/reports/block-physics-2026-12-12.md), and for curved Ground
with balls and cylinders in [`block-physics-curved-2026-12-12.md`](research/reports/block-physics-curved-2026-12-12.md),
for Ground made of cubes in [`block-physics-cubes-2026-12-13.md`](research/reports/block-physics-cubes-2026-12-13.md),
for cube sizes in [`block-physics-cube-sizes-2026-12-13.md`](research/reports/block-physics-cube-sizes-2026-12-13.md),
and for steep hills and settling in [`block-physics-steep-2026-12-13.md`](research/reports/block-physics-steep-2026-12-13.md).

## Layout

```
src/        game code                                GPL-3.0-or-later
  logic/      the simulation, headless (no DOM, runs in Node)
  app/        the page: three.js drawing, input, the frame loop
  index.html  the page
test/       node --test tests (logic)                GPL-3.0-or-later
scripts/    build, dev server, benchmarks
research/   reports                                  CC-BY-SA-4.0
LICENSES/   full license texts
REUSE.toml  which license applies to which path
```

In `src/logic/`, `rules.js` holds every tuned number; `world.js` is one Level's simulation (Ground, Blocks, Hole,
Rim); `ground.js` the Ground's shape (flat, hills, steep, bowl, smooth or of cubes); `layout.js` lays out the town of boxes, balls and cylinders; `autopilot.js` steers the Hole for benchmarks. In `src/app/`, `main.js` runs the
frame loop and the on-screen line; `render.js` draws with three.js; `input.js` turns a finger into steering.

**How the Hole works.** Physics is [Rapier](https://rapier.rs) (3D, WebAssembly). The Ground stays solid
everywhere. A Block that fits through the Hole, with its centre over it, stops colliding with the Ground and
collides with the Rim instead: a frictionless ring of walls that lines the shaft below the Hole and moves with it.
The Rim's top edge meets the Ground all round, so a Block half over the edge tips in, and one too long to fit bridges the
Hole until it moves on. Below the Swallow Depth a Block is Swallowed and removed. The drawing does the same trick:
the Ground's shader leaves out a disc where the Hole is, and the Ground hides whatever is below it.

## Working on it

Needs Node 22.

```bash
npm ci
npm run dev      # http://localhost:8083, rebuilt on every reload; reachable from an iPad on the same Wi-Fi
npm test         # the logic tests
npm run build    # dist/, a static site
```

**Testing aids**, in the address: `?blocks=N` (default 1000), `?auto=1` (the Autopilot steers),
`?ground=flat|hills|steep|bowl`, `?cubes=0.5|1|2|mixed` (the Ground is made of cubes, like a voxel world, of that size in metres, or 8 m tiles
of each), `?shapes=mixed|boxes` (default mixed: boxes, balls and cylinders), `?seed=N`,
`?dpr=N` (drawing resolution, default `min(devicePixelRatio, 2)`), `?shadows=1`, `?settle=0` (don't let the town settle before the first frame). `?garbage=N` makes N thousand throwaway objects a frame, to provoke garbage
collection. The line at the top also says, over the last 10 seconds, in what share of all frames and of slow (over 20 ms) frames a garbage
collection ran (`src/app/gcwatch.js`): if slow frames have one much more often than frames in general, collection is
behind them. The line at the top shows the frame
rate now and the lowest in the last 5 seconds, the milliseconds spent on physics and on drawing each frame, and how
many Blocks are left and awake. Links there switch Block counts, Ground, shapes and the Autopilot.

**Benchmarks:**

```bash
npm run bench          # physics alone, in Node: --counts 250,1000 --seconds 30 --no-sleep --grounds --shapes --cubes
npm run bench-browser  # the page in Playwright's Chromium: --counts --seconds --dpr --query --headed
```

## License

This project is [REUSE](https://reuse.software)-compliant; `REUSE.toml` is the authoritative mapping from paths to
licenses.

- **Code** is licensed under the GNU General Public License, version 3 or (at your option) any later version. See
  [`LICENSE`](LICENSE).
- **Prose** (research notes, READMEs and other Markdown files) and anything in `assets/` are licensed under the
  Creative Commons Attribution-ShareAlike 4.0 International license. See
  [`LICENSES/CC-BY-SA-4.0.txt`](LICENSES/CC-BY-SA-4.0.txt).

Third-party code bundled into the page: [three.js](https://threejs.org) (MIT) and
[Rapier](https://rapier.rs) (`@dimforge/rapier3d-compat`, Apache-2.0), both compatible with GPL-3.0.

New source files start with an SPDX header:

```js
// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later
```
