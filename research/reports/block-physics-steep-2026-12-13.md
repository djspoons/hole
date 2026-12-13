# Steep hills, settling before play, and a steadier camera

Written 2026-12-13, after [cube sizes](block-physics-cube-sizes-2026-12-13.md).

## What changed

- **`?ground=steep`:** the hills' waves twice as high, up to about 3.4 m from hollow to crest, with slopes up to about
  32°. Box towers lean but hold (box friction holds to about 31°); balls and cylinders roll far and knock into things.
- **Settling before play.** Before the first frame the page now runs the physics with the Hole still, until no more
  than 1% of the Blocks (at least 20) are moving, for at most 4 game seconds. Blocks laid out over ledges have tipped
  and balls have rolled before anything is drawn. The top line says how long it took; `?settle=0` turns it off.
- **The camera eases up and down.** It still follows the Hole across at once, but its height moves about two thirds of
  the way to the Hole's in 0.6 s (`RULES.cameraEase`), so a hill or a ledge no longer jolts the view.
- **A bug fixed in mixed cube sizes.** The physics' tiles were 4 m out of line with the drawing's and the heights', so
  some columns had the wrong size, and a few balls fell through gaps. A test now checks that the columns tile the
  square with the right size and height everywhere.

## Settling: how long it takes

On this machine (Intel Xeon @ 2.30 GHz), with 4,000 Blocks and balls and cylinders: no time on flat Ground, about
1.9 s on hills, 2.2 s on steep hills, 1.9 s on mixed cubes and 3.5 s on 0.5 m cubes, the last three stopped by the
4 s cap. On hills and steep hills things are still rolling when it stops: rolling balls keep knocking towers and
waking more Blocks, and it takes 20 s or more of game time to come fully to rest. A game would want to do this once
per Level, behind a title card, or save the settled Level.

## Cost of steep hills

`npm run bench -- --counts 2000,4000 --grounds steep --shapes boxes,mixed --cubes 0,mixed --seconds 30` (no settling
first, as in earlier reports). Milliseconds per physics step; the frame budget is 16.7 ms.

| Blocks | Ground | shapes | mean | p99 | max | awake, mean | awake, max |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 2,000 | steep | boxes | 3.58 | 7.98 | 11.62 | 226 | 389 |
| 4,000 | steep | boxes | 4.71 | 8.58 | 14.27 | 203 | 402 |
| 2,000 | steep | mixed | 4.61 | 10.19 | 14.96 | 211 | 401 |
| 4,000 | steep | mixed | 6.18 | 17.35 | 20.62 | 246 | 840 |
| 2,000 | steep, mixed cubes | boxes | 3.12 | 19.39 | 23.51 | 116 | 998 |
| 4,000 | steep, mixed cubes | boxes | 6.04 | 44.01 | 54.10 | 203 | 2,224 |
| 2,000 | steep, mixed cubes | mixed | 2.53 | 13.64 | 18.38 | 87 | 823 |
| 4,000 | steep, mixed cubes | mixed | 5.70 | 34.44 | 41.29 | 194 | 1,761 |

Smooth steep hills cost about half again as much as gentle ones, steady through the run. On steep cubes the worst steps
are the opening tumble off the ledges (2,000 Blocks at once); settling before play takes those out of play time.
