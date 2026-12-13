# Block physics on curved Ground, with balls and cylinders

Written 2026-12-12, after [the first prototype report](block-physics-2026-12-12.md). Same machine and method.

**Question.** The owner wants plain geometric solids, big structures built from small blocks that topple, and a
curved world surface so things slide and roll. What do curved Ground and round shapes cost the 60 fps budget?

## TL;DR

- **Still within budget, but rolling things are what eat the headroom.** With 4,000 Blocks the physics step
  averages 2.6 to 4.1 ms on every Ground with boxes only, and with balls and cylinders on flat Ground. Balls and
  cylinders on curved Ground cost the most: **6.2 ms on hills, 9.6 ms in the bowl** (p99 12.7 and 15.7 ms), against
  16.7 ms a frame. At 2,000 Blocks every case averages under 3.5 ms.
- **The bowl collects.** Everything that rolls ends up at the bottom, in a pile that the Hole keeps stirring: ~600 Blocks
  awake on average at 4,000. Hills keep rolling things in many small hollows instead, about half as many awake.
- **Boxes don't slide** on these slopes (none is steeper than about 20°, and box friction holds to about 30°). Only
  balls roll, and cylinders roll once knocked onto their side. Steeper Ground would set boxes sliding too and cost
  more.
- Two fixes were needed to get things to rest on curved Ground (below). With them a hilly town of 3,000 Blocks
  settles to under 10 moving within 25 s, with no Hole.

## What was added

- `?ground=flat|hills|bowl` (`src/logic/ground.js`). **Hills:** two crossing waves, hollows about 16 m apart, up to
  1.2 m deep. **Bowl:** rises with the square of the distance from the centre, 5 m up at the Arena's edge. Curved
  Ground is a triangle mesh with 1 m cells; flat stays one box. The same height function, written in GLSL, lets the
  Ground's shader cut the Hole out and trims the shaft wherever it is above the Ground.
- The Rim follows the Ground: each of its walls is raised or lowered every step so its top meets the Ground where it is.
- `?shapes=mixed` (the page's default) adds **balls** (loose, spaced apart) and **cylinders** (silos of stacked
  cylinders, barrels on end among the crates, some posts, some big drums). `?shapes=boxes` is the town from the first
  report. Each shape is one instanced mesh: three draw calls in all.
- Each plot sits on the Ground's tangent plane at its centre, so towers lean with the slope.

Fixes found on the way:

- **Plots in hollows started sunk into the Ground** (the Ground curves up above the tangent plane), and a few boxes fell
  through the mesh and out of the world. Each plot is now lifted clear of the Ground over its whole lot.
- **Balls never stopped rocking** in the hollows, because Rapier has no rolling resistance, and kept knocking
  others awake. Balls and cylinders now have spin damping 1.5 and speed damping 0.375.

## Results

`npm run bench -- --counts 1000,2000,4000 --grounds flat,hills,bowl --shapes boxes,mixed --seconds 30`. Intel Xeon @
2.10 GHz, Node 22.23, Autopilot steering, 30 game seconds per row. Milliseconds per physics step; the frame budget is
16.7 ms.

| Blocks | Ground | shapes | mean | p99 | max | awake, mean | awake, max | Swallowed |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1,000 | flat | boxes | 1.20 | 3.06 | 9.19 | 50 | 186 | 632 |
| 2,000 | flat | boxes | 1.84 | 5.18 | 8.44 | 52 | 137 | 668 |
| 4,000 | flat | boxes | 3.17 | 5.07 | 10.74 | 59 | 171 | 658 |
| 1,000 | flat | mixed | 0.98 | 2.18 | 4.76 | 35 | 106 | 263 |
| 2,000 | flat | mixed | 1.49 | 2.73 | 3.74 | 32 | 115 | 270 |
| 4,000 | flat | mixed | 2.58 | 4.01 | 10.48 | 35 | 134 | 261 |
| 1,000 | hills | boxes | 1.70 | 3.42 | 4.87 | 113 | 254 | 655 |
| 2,000 | hills | boxes | 2.81 | 4.87 | 7.85 | 171 | 311 | 682 |
| 4,000 | hills | boxes | 4.10 | 6.09 | 10.70 | 166 | 308 | 671 |
| 1,000 | hills | mixed | 1.98 | 3.31 | 3.98 | 108 | 216 | 178 |
| 2,000 | hills | mixed | 3.43 | 5.39 | 7.03 | 180 | 340 | 215 |
| 4,000 | hills | mixed | 6.17 | 12.69 | 14.33 | 311 | 817 | 168 |
| 1,000 | bowl | boxes | 1.18 | 2.82 | 3.40 | 53 | 183 | 619 |
| 2,000 | bowl | boxes | 1.91 | 3.48 | 5.00 | 54 | 179 | 675 |
| 4,000 | bowl | boxes | 3.25 | 5.79 | 10.20 | 56 | 220 | 662 |
| 1,000 | bowl | mixed | 2.06 | 5.89 | 7.11 | 121 | 339 | 151 |
| 2,000 | bowl | mixed | 2.70 | 4.43 | 5.90 | 151 | 256 | 577 |
| 4,000 | bowl | mixed | 9.59 | 15.70 | 18.93 | 597 | 974 | 724 |

The mixed town Swallows fewer Blocks in 30 s on flat Ground and hills because silos and big drums take more growing
into; the Swallowed count is the Autopilot's, not a measure of play.

On hills, collapses keep more boxes moving than on flat Ground (about 170 awake against 55): what falls on a slope
slides and tumbles further before it rests.

## Reading it for the game

- A Level of 2,000 Blocks on any of these Grounds leaves most of the frame free, even on a CPU half this one's speed.
- At 4,000 Blocks, round shapes on curved Ground are where a slower iPad would start dropping frames. The levers, from
  cheapest: fewer balls (they cause most of the motion), shallower Ground, more damping (things settle sooner, but
  roll less), and keeping big piles from forming where the Hole will stir them.
- The frame rate on the iPad is still the open question. Try `?ground=bowl&blocks=4000&auto=1`, the heaviest case
  here.
