# Block physics at 60 fps: prototype report

Written 2026-12-12. The prototype is the code in `src/` at the commit that adds this report.

**Question.** Can the physics of a set of blocks, falling into and being swallowed by a hole in the ground, be
simulated and drawn in a browser at 60 fps?

## TL;DR

- **Yes for physics, with room to spare, as long as most Blocks are at rest.** With Rapier (3D, WebAssembly), a
  town of 4,000 Blocks costs **2.7 ms per step on average** here (p99 4.9 ms) while the Hole sweeps through it
  Swallowing all the time. 60 fps leaves 16.7 ms a frame. Even 8,000 Blocks average 3.9 ms.
- **What costs is awake Blocks, not total Blocks.** Blocks at rest sleep and cost almost nothing. While the Hole is
  busy, about 50 to 60 Blocks are awake at once on average, at most about 200. If every Block is kept awake, the budget
  runs out between 500 and 1,000 Blocks (1,000 awake: 8.9 ms mean, 16 ms p99). So a level design rule falls out:
  **keep what moves at once to a few hundred Blocks.** Towers that collapse in one go are the thing to watch.
- **Drawing is cheap on the CPU.** Every Block is one instance of one box, so the whole town is one draw call; the
  page spends 0.4 to 0.6 ms a frame building it, from 250 to 8,000 Blocks. GPU time on an iPad is not measured
  here (see *What this does not answer*).
- **Not yet proven on the iPad.** This machine has no GPU (Chromium draws WebGL in software, which alone holds a
  near-empty scene to ~30 fps), and its CPU is not an iPad's. The physics numbers are CPU times and carry over with
  a factor for the iPad's CPU; the frame rate itself needs the iPad. The page shows its frame rate on screen for
  that check.

## What was built

A Level is a town on a 80 m square: plots on a street grid, each a stacked tower of cubes, loose crates, tall posts
or one big Block. The Hole starts with a 0.9 m radius, heads for wherever the finger is, and grows with the volume
it Swallows (to 6 m). `?blocks=N` sets the town's size; `?auto=1` has the Autopilot steer it along an outward
spiral, the busiest case, used by both benchmarks.

**Physics: Rapier** (`@dimforge/rapier3d-compat` 0.21, Apache-2.0). The Ground is solid; the Hole is not a gap in
it. A Block that fits through the Hole with its centre over it switches collision group: it stops colliding with the
Ground and collides with the **Rim**, a ring of 24 frictionless walls lining the shaft, moving with the Hole. The
Rim's top is level with the Ground, so a Block half over the edge tips in, and one too long for the Hole bridges it
until the Hole moves along. Below 2.5 m a Block is Swallowed and removed from the world. Tests in
`test/world.test.js` check each of those. Sorting Blocks into groups is a plain loop over all of them each step;
it is inside the timings below.

Two findings from building it:

- The Rim must be **frictionless**. With friction, a Block resting on the moving Rim's top edge was dragged along at
  the Hole's speed and flung metres away.
- Rapier wakes a body when it finds a new contact, so a freshly laid-out town is all awake on its first step. The
  world takes one step and then puts every Block to sleep.

**Drawing: three.js** (0.187, MIT) on WebGL. The Ground is a ring whose inner edge is the Hole, so anything below
Ground level is hidden except through the Hole; the shaft is a dark open cylinder. Blocks are one `InstancedMesh`;
a sleeping Block's matrix isn't touched again. No shadows by default (`?shadows=1` turns them on).

**Frame loop:** fixed 1/60 s physics steps with an accumulator, at most 4 per frame, as in Snakes.

## Results

### Physics alone, in Node

`npm run bench -- --no-sleep --seconds 30`: the same Rapier WebAssembly the page runs, 30 game seconds per row,
Autopilot steering. Intel Xeon @ 2.10 GHz, Node 22.23. Times are milliseconds per step; the 60 fps budget for
physics *and* drawing is 16.7 ms.

| Blocks | sleep | mean | p99 | max | awake, mean | awake, max | Swallowed |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 250 | yes | 0.45 | 2.40 | 6.07 | 20 | 153 | 81 |
| 500 | yes | 0.67 | 2.55 | 3.53 | 42 | 197 | 333 |
| 1,000 | yes | 1.10 | 3.05 | 6.30 | 50 | 186 | 632 |
| 2,000 | yes | 1.73 | 4.09 | 6.77 | 52 | 137 | 668 |
| 4,000 | yes | 2.73 | 4.85 | 9.95 | 59 | 171 | 658 |
| 8,000 | yes | 3.85 | 7.99 | 19.82 | 57 | 155 | 683 |
| 250 | no | 1.73 | 3.66 | 7.02 | 199 | 250 | 74 |
| 500 | no | 3.34 | 7.58 | 12.33 | 331 | 500 | 328 |
| 1,000 | no | 8.92 | 16.06 | 26.22 | 774 | 1,000 | 618 |
| 2,000 | no | 23.49 | 36.03 | 48.64 | 1,780 | 2,000 | 611 |
| 4,000 | no | 55.55 | 74.00 | 111.64 | 3,769 | 4,000 | 638 |
| 8,000 | no | 84.26 | 134.09 | 146.02 | 5,286 | 5,496 | 587 |

"sleep no" keeps every Block awake: the worst case, as if the whole town moved at once. The cost tracks the awake
count, roughly 10 µs per awake Block plus contacts; with sleep on, the rest of the town adds about 0.3 ms per
1,000 Blocks (broad phase and the group-sorting loop).

### The page, in headless Chromium

`npm run bench-browser -- --counts 250,1000,2000,4000,8000 --seconds 8`: Chromium 158, 1180×820 at dpr 1,
Autopilot steering, after a 3 s warm-up. WebGL here is **SwiftShader, a software renderer**, so the frame rate is
the software renderer's limit, not the game's: with only 10 Blocks it manages 32 fps.

| Blocks | fps | 1% low fps | physics per step (ms) | building the draw (ms/frame) | awake, mean |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 32 | 20 | 0.17 | 0.26 | 2 |
| 250 | 24 | 15 | 1.16 | 0.37 | 59 |
| 1,000 | 18 | 15 | 1.71 | 0.37 | 71 |
| 2,000 | 15 | 12 | 2.48 | 0.43 | 76 |
| 4,000 | 13 | 10 | 3.91 | 0.55 | 93 |
| 8,000 | 12 | 10 | 5.20 | 0.59 | 103 |

Physics per step in the browser is a little above Node's (the page also runs Chromium's compositor and software
GL on the same 4 cores, and at low frame rates runs up to 4 steps a frame, so more Blocks are awake per frame).
"Building the draw" is the CPU side only: updating instance matrices and issuing the one draw call.

## Reading it for the iPad

- **CPU.** Rapier's WebAssembly runs single-threaded. Recent iPad cores (A14 onwards) are generally faster per core
  than this 2.1 GHz cloud Xeon; an A12 (iPad 8th gen) is probably in the same range. *An estimate, not measured.* Even
  at twice the cost, 4,000 Blocks with sleep on stays under ~6 ms mean and ~10 ms p99.
- **GPU.** One instanced draw of a few thousand 12-triangle boxes, unlit-Lambert shading, no shadows: tiny
  next to what WebGL on Metal handles. Fill rate at 2x resolution is the cost the Snakes rendering survey flagged;
  `?dpr=1` and `?dpr=1.5` are there to compare.
- **Spikes.** The worst steps (p99 and max) come when a tower collapses and a few hundred Blocks wake at once. At
  8,000 Blocks the max step was 19.8 ms, one dropped frame. Level design that caps towers' size is the lever.

## What this does not answer

- **The frame rate on a real iPad.** Open the page on the iPad with `?blocks=4000&auto=1` and read the line at the top
  (fps now, lowest in the last 5 s, physics and draw ms). Try `?dpr=1` and `?shadows=1` too.
- **Download size.** The page is 4.7 MB minified, 1.8 MB gzipped, almost all of it Rapier's WebAssembly embedded as
  base64 by the `-compat` build. The non-compat build loads a separate `.wasm` file (about a third smaller, and
  streamed). Fine for a prototype; worth fixing before offline play.
- **Feel.** Gravity is 1.5x Earth's and the Hole moves at 7 m/s; neither is tuned.
- Alternatives (cannon-es, a custom 2.5D simulation) weren't built: Rapier answered the question with margin.
