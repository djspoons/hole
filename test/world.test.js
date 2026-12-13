// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initPhysics, createWorld } from '../src/logic/world.js';
import { layoutBlocks } from '../src/logic/layout.js';
import { RULES } from '../src/logic/rules.js';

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
