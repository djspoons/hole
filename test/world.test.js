// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initPhysics, createWorld } from '../src/logic/world.js';
import { layoutBlocks } from '../src/logic/layout.js';
import { RULES } from '../src/logic/rules.js';
import { groundHeight, cubeColumns, cubeSizer } from '../src/logic/ground.js';

await initPhysics();

const run = (world, seconds, steer) => {
  const swallowed = [];
  for (let i = 0; i < seconds / RULES.step; i++) {
    if (steer) steer(i);
    swallowed.push(...world.step());
  }
  return swallowed;
};

test('the layout gives exactly the Blocks asked for, the same for the same seed', () => {
  const a = layoutBlocks({ count: 700, seed: 3 });
  assert.equal(a.length, 700);
  assert.deepEqual(layoutBlocks({ count: 700, seed: 3 }), a);
});

test('a laid-out Level starts at rest: every Block asleep, and still asleep a second later', () => {
  const world = createWorld({ blocks: 400 });
  assert.deepEqual(world.counts(), { left: 400, awake: 0 });
  run(world, 1);
  assert.equal(world.counts().awake, 0);
  world.free();
});

const crate = (x, z, s, y = s / 2) => ({ x, y, z, yaw: 0, sx: s, sy: s, sz: s, colour: 0 });

test('a Block the Hole moves under, small enough to fit, is Swallowed, and the Hole grows', () => {
  const world = createWorld({ layout: [crate(5, 0, 0.6)] });
  world.steer(5, 0);
  const swallowed = run(world, 3);
  assert.deepEqual(swallowed.map((b) => b.id), [0]);
  assert.ok(world.hole.r > RULES.holeStartRadius);
  world.free();
});

test('a Block too big for the Hole stays on the Ground when the Hole is under it', () => {
  const world = createWorld({ layout: [crate(5, 0, 2)] });
  world.steer(5, 0);
  run(world, 3);
  const [big] = world.blocks;
  assert.equal(big.swallowed, false);
  assert.ok(Math.abs(big.body.translation().y - 1) < 0.05, 'it still stands on the Ground');
  world.free();
});

test('a long Block lying across the Hole is held up by the Rim until the Hole moves on and it tips in', () => {
  const plank = { x: 5, y: 0.15, z: 0, yaw: 0, sx: 2.4, sy: 0.3, sz: 0.3, colour: 0 };
  const world = createWorld({ layout: [plank] });
  world.steer(5, 0);
  run(world, 2);
  const [b] = world.blocks;
  assert.equal(b.swallowed, false, 'it bridges the Hole');
  world.steer(5.8, 0);
  run(world, 4);
  assert.equal(b.swallowed, true, 'it tipped in once the Hole moved along it');
  world.free();
});

test('the Hole sweeping through a town Swallows Blocks steadily', () => {
  const world = createWorld({ blocks: 500 });
  const swallowed = run(world, 10, (i) => world.steer(Math.cos(i / 80) * 6, Math.sin(i / 80) * 6));
  assert.ok(swallowed.length > 20, `Swallowed ${swallowed.length}`);
  world.free();
});

test('Blocks the Hole is not under never fall through the Ground', () => {
  const world = createWorld({ blocks: 300, sleep: false });
  run(world, 3);
  for (const b of world.blocks) assert.ok(b.body.translation().y > 0, `Block ${b.id} is above the Ground`);
  world.free();
});

test('balls and cylinders are Swallowed like boxes, and a cylinder too wide for the Hole is not', () => {
  const ball = { shape: 'ball', x: 5, y: 0.3, z: 0, q: { x: 0, y: 0, z: 0, w: 1 }, sx: 0.6, sy: 0.6, sz: 0.6, colour: 0 };
  const drum = { shape: 'cylinder', x: -5, y: 0.5, z: 0, q: { x: 0, y: 0, z: 0, w: 1 }, sx: 2.2, sy: 1, sz: 2.2, colour: 0 };
  const world = createWorld({ layout: [ball, drum] });
  world.steer(5, 0);
  assert.deepEqual(run(world, 2).map((b) => b.id), [0]);
  world.steer(-5, 0);
  run(world, 3);
  assert.equal(world.blocks[1].swallowed, false);
  world.free();
});

for (const ground of ['hills', 'bowl']) {
  test(`on ${ground} Ground, a laid-out town of boxes stays where it is put`, () => {
    const world = createWorld({ blocks: 600, ground });
    const before = world.blocks.map((b) => ({ ...b.body.translation() }));
    run(world, 2);
    const moved = world.blocks.filter((b, i) => Math.hypot(b.body.translation().x - before[i].x, b.body.translation().z - before[i].z) > 0.05);
    assert.ok(moved.length < 6, `${moved.length} boxes moved`);
    world.free();
  });

  test(`on ${ground} Ground, the Hole Swallows a box on a slope`, () => {
    const h = groundHeight(ground);
    const [x, z] = [9, 4];
    // A crate whose underside meets the Ground's tangent plane closely enough; it may settle a little.
    const world = createWorld({ ground, layout: [crate(x, z, 0.6, h(x, z) + 0.32)] });
    world.steer(x, z);
    assert.deepEqual(run(world, 4).map((b) => b.id), [0]);
    world.free();
  });
}

test('on hills, loose balls roll downhill, then come to rest', () => {
  const world = createWorld({ blocks: 3000, ground: 'hills', round: true });
  const balls = world.blocks.filter((b) => b.shape === 'ball');
  assert.ok(balls.length > 50);
  const start = balls.map((b) => b.body.translation().y);
  run(world, 30);
  const left = balls.filter((b) => !b.swallowed);
  const dropped = left.filter((b) => b.body.translation().y < start[balls.indexOf(b)] - 0.05);
  assert.ok(dropped.length > left.length / 3, `${dropped.length} of ${left.length} balls rolled downhill`);
  assert.ok(world.counts().awake < 60, `${world.counts().awake} Blocks still moving`);
  world.free();
});

test('on Ground Cubes, a laid-out town starts at rest on the cube tops', () => {
  const world = createWorld({ blocks: 1000, ground: 'hills', cubes: true, round: true });
  run(world, 2);
  assert.ok(world.counts().awake < 10, `${world.counts().awake} Blocks moving`);
  world.free();
});

test('on Ground Cubes, the Hole sweeping through Swallows Blocks, and none leave the world', () => {
  for (const ground of ['hills', 'bowl']) {
    const world = createWorld({ blocks: 1500, ground, cubes: true });
    const swallowed = run(world, 20, (i) => world.steer(Math.cos(i / 80) * (4 + i / 200), Math.sin(i / 80) * (4 + i / 200)));
    assert.ok(swallowed.length > 50, `${ground}: Swallowed ${swallowed.length}`);
    assert.equal(world.stats.lost, 0, `${ground}: Blocks lost`);
    world.free();
  }
});

test('a sleeping Block an awake one lands on is woken, and does not sink into the Ground', () => {
  // The awake one (marked as laid out over a ledge, so it starts awake) rests half on the sleeping one's edge. Without
  // the wake-up in world.js the lower one sinks 0.6 m into the Ground.
  const below = crate(5, 0, 0.49);
  const above = { ...crate(5.3, 0, 0.49, 0.745), level: false };
  const world = createWorld({ layout: [below, above] });
  let lowest = Infinity;
  for (let i = 0; i < 60; i++) {
    world.step();
    lowest = Math.min(lowest, world.blocks[0].body.translation().y);
  }
  assert.ok(lowest > 0.2, `the lower Block sank to ${lowest.toFixed(2)}`);
  world.free();
});

test('on Ground Cubes, a Block laid out mostly over a ledge tips off it', () => {
  const h = groundHeight('hills', 1);
  // Find a ledge: a column one cube higher than the next one along x.
  let edge = null;
  for (let x = 3.5; x < 30 && !edge; x += 1) if (h(x, 0.5) - h(x + 1, 0.5) === 1) edge = { x: Math.ceil(x), top: h(x, 0.5) };
  assert.ok(edge, 'found a ledge');
  // A 0.6 m crate standing on the high column's edge, its centre 0.2 m out over the drop.
  const spec = { ...crate(edge.x + 0.2, 0.5, 0.6, edge.top + 0.302), level: false };
  const world = createWorld({ ground: 'hills', cubes: 1, layout: [spec] });
  run(world, 2);
  assert.ok(world.blocks[0].body.translation().y < edge.top, 'it fell to the lower column');
  world.free();
});

test('Ground Cubes of mixed sizes: the town settles, and the Hole sweeping through loses nothing', () => {
  const world = createWorld({ blocks: 1500, ground: 'hills', cubes: 'mixed', round: true });
  // Blocks laid out over ledges tumble off first; give them time.
  run(world, 6);
  // A few cylinders on their sides keep rolling slowly for a while.
  assert.ok(world.counts().awake < 40, `${world.counts().awake} Blocks moving`);
  const swallowed = run(world, 20, (i) => world.steer(Math.cos(i / 80) * (4 + i / 200), Math.sin(i / 80) * (4 + i / 200)));
  assert.ok(swallowed.length > 30, `Swallowed ${swallowed.length}`);
  assert.equal(world.stats.lost, 0);
  world.free();
});

test('Ground Cube columns tile the whole square, each with the size and height the Ground has there', () => {
  for (const cubes of [0.5, 1, 2, 'mixed']) {
    const h = groundHeight('hills', cubes);
    const columns = cubeColumns(h, cubes, 60); // 60: not a whole number of mixed tiles, as in world.js
    const area = columns.reduce((a, c) => a + c.size ** 2, 0);
    assert.equal(area, 120 * 120, `${cubes}: the columns cover the square`);
    for (const c of columns) {
      assert.equal(c.size, cubeSizer(cubes)(c.x0 + 0.01, c.z0 + 0.01), `${cubes}: size at ${c.x0}, ${c.z0}`);
      assert.equal(c.top, h(c.x0 + c.size / 2, c.z0 + c.size / 2), `${cubes}: top at ${c.x0}, ${c.z0}`);
    }
  }
});

test('settle() brings a town on Ground Cubes to rest before play, losing nothing', () => {
  const world = createWorld({ blocks: 1500, ground: 'hills', cubes: 'mixed', round: true });
  world.settle();
  // Settling stops after RULES.settleSeconds, with a few cylinders on their sides still rolling slowly.
  assert.ok(world.counts().awake <= 40, `${world.counts().awake} Blocks moving`);
  assert.equal(world.stats.lost, 0);
  world.free();
});
