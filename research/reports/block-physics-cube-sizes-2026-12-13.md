# Ground Cube sizes, and Blocks over ledges

Written 2026-12-13, after [Ground Cubes](block-physics-cubes-2026-12-13.md).

**Asked.** Blocks laid out hanging over a ledge didn't fall. And could Ground Cubes come in different sizes: small
for more fluid tumbling, large for big Blocks to rest on?

## What changed

- **Sizes:** `?cubes=0.5`, `?cubes=1`, `?cubes=2` (metres), and `?cubes=mixed`: the Ground is cut into 8 m square tiles,
  each of 0.5, 1 or 2 m cubes in a fixed scramble. Heights are rounded to each tile's own cube size, so tiles meet
  with small steps. Physics has one voxel collider per size; the drawing outlines each tile's cubes at its own size.
- **Blocks over ledges now tip off.** Every laid-out Block used to start asleep. On Ground Cubes, one whose footprint
  spans a ledge now starts awake and falls if its weight is over the drop. A test lays a crate 0.2 m out over a ledge
  and checks it drops.
- **A Rapier quirk, fixed for every Ground.** A Block put to sleep by hand could be pushed by an awake Block resting on
  it without waking, and while asleep it has no contact with the Ground: it sank up to 0.6 m into the Ground, or
  through it. This is what made the first try at the ledge fix lose Blocks out of the world. Each step now wakes any
  sleeping Block that moved. A test reproduces the sink (it fails without the fix).

## Cost

`npm run bench -- --counts 4000 --grounds hills,bowl --shapes mixed --cubes 0.5,1,2,mixed --seconds 30`. Node 22.23,
Intel Xeon @ 2.30 GHz, 4,000 Blocks with balls and cylinders, Autopilot steering. Milliseconds per physics step; the
frame budget is 16.7 ms.

| Ground | cubes | mean | p99 | max | awake, mean | awake, max |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| hills | 0.5 m | 4.60 | 28.56 | 56.47 | 169 | 2,171 |
| hills | 1 m | 3.39 | 5.54 | 13.27 | 62 | 521 |
| hills | 2 m | 2.77 | 4.35 | 7.94 | 40 | 314 |
| hills | mixed | 3.77 | 15.10 | 26.35 | 115 | 1,324 |
| bowl | 0.5 m | 4.64 | 24.02 | 33.15 | 191 | 2,077 |
| bowl | 1 m | 3.79 | 10.53 | 20.63 | 108 | 976 |
| bowl | 2 m | 3.53 | 6.76 | 19.46 | 63 | 641 |
| bowl | mixed | 4.07 | 20.11 | 28.19 | 143 | 1,775 |

The averages stay well inside the budget. The worst steps all come in the **first second of a Level**: with small
cubes, many more Blocks are laid out across a ledge, and they all tumble at once (2,000 awake at 0.5 m). After that it
settles to the usual few dozen. That start-up burst would drop frames on an iPad too; the fixes are cheap: let the
town settle before the Round starts (behind a title card), or lay out plots so they don't straddle ledges.
