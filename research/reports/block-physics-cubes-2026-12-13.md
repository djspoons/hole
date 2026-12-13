# Block physics on Ground Cubes

Written 2026-12-13, after [curved Ground](block-physics-curved-2026-12-12.md).

**Question.** What does Ground made of cubes, like a voxel world, cost? `?cubes=1` makes any Ground (flat, hills,
bowl) of 1 m Ground Cubes: columns as tall as the smooth Ground at their centre, rounded to whole cubes.

## TL;DR

- **Cheaper than smooth curved Ground.** At 4,000 Blocks the physics step averages **2.4 to 3.1 ms** on cube hills
  and a cube bowl, with or without balls and cylinders (p99 at most 5.1 ms), against 6.2 and 9.6 ms for round shapes
  on smooth hills and in the smooth bowl. Every cube top is level, so balls stop instead of rolling on, and about 40
  Blocks are moving at once.
- What rolls on Ground Cubes rolls off a ledge and stops on the terrace below. Slopes no longer gather things in the
  hollows or the bowl's bottom, so a cube bowl plays less like a bowl.

## How it works

- **Physics:** Rapier's voxel shape (`ColliderDesc.voxels`), one collider for the whole Ground. Each column is filled
  from its top down to its lowest neighbour's top, so every face that shows is solid: about 20,000 voxels.
- **Drawing:** one mesh of the faces that show (grass tops, earth sides, each column's colour varied a little), with
  every cube's edges drawn by the Ground's shader. The Hole cuts through it as on smooth Ground.
- **Laying out:** plots stay level, and each stack of Blocks stands on the highest cube top under it, so a tower
  across a ledge is staggered.

**A bug it showed up, fixed for every Ground.** When the Hole crossed a ledge, its Rim jumped a metre up or down in
one step, and the jolt flung Blocks in the shaft out of the world. The Rim now rises or sinks at most 4 m/s, and its
walls reach 4 m below the shaft's floor, so on sloping Ground a wall whose top is higher than the Hole's centre still
meets the floor. A test sweeps the Hole through cube hills and a cube bowl and checks no Block leaves the world.

## Results

`npm run bench -- --counts 2000,4000 --grounds hills,bowl --shapes boxes,mixed --cubes --seconds 30`. Node 22.23, Intel
Xeon @ 2.30 GHz (this run's machine reported a slightly faster clock than the earlier reports' 2.10 GHz; compare
loosely). Milliseconds per physics step; the frame budget is 16.7 ms.

| Blocks | Ground | shapes | mean | p99 | max | awake, mean | awake, max | Swallowed |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2,000 | hills, cubes | boxes | 2.13 | 4.58 | 17.08 | 63 | 183 | 688 |
| 4,000 | hills, cubes | boxes | 3.09 | 5.10 | 11.58 | 62 | 176 | 638 |
| 2,000 | hills, cubes | mixed | 1.31 | 2.44 | 4.03 | 33 | 124 | 265 |
| 4,000 | hills, cubes | mixed | 2.64 | 4.93 | 6.82 | 41 | 314 | 248 |
| 2,000 | bowl, cubes | boxes | 1.53 | 2.66 | 5.10 | 53 | 158 | 610 |
| 4,000 | bowl, cubes | boxes | 2.53 | 4.38 | 8.37 | 56 | 129 | 606 |
| 2,000 | bowl, cubes | mixed | 1.40 | 2.74 | 5.46 | 34 | 138 | 222 |
| 4,000 | bowl, cubes | mixed | 2.44 | 4.04 | 7.52 | 40 | 314 | 221 |

The one 17 ms step (2,000 Blocks, cube hills, boxes) is a single tower collapse; its p99 is 4.6 ms.

The drawn Ground has more triangles than the smooth one (about 60,000 for cube hills and 77,000 for the cube bowl, against
51,000, out to 80 m from the centre), which no iPad
GPU will notice. The frame rate on the iPad is still to be checked: try `?ground=hills&cubes=1&blocks=4000&auto=1`.
