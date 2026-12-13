// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// `npm run bench`: times the physics alone, in Node, with no drawing. For each Block count it lays out a Level,
// lets the Autopilot steer the Hole through it, and times every step.
//
//   --counts 250,1000,4000   which Block counts
//   --seconds 30             game seconds to simulate for each
//   --no-sleep               also run each count with every Block kept awake (the worst case)
//   --grounds flat,hills     which Grounds (flat, hills, bowl; default flat)
//   --cubes 0.5,1,2,mixed    make the Ground of Ground Cubes of these sizes (default: smooth Ground)
//   --shapes boxes,mixed     boxes only, or boxes, balls and cylinders (default boxes)
//
// Node runs the same Rapier WebAssembly the page does, so these are the page's physics costs on this machine's CPU.

import { initPhysics, createWorld } from '../src/logic/world.js';
import { createAutopilot } from '../src/logic/autopilot.js';
import { RULES } from '../src/logic/rules.js';
import { summarise, table } from './bench-summary.mjs';
import os from 'node:os';

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i < 0 ? d : process.argv[i + 1];
};
const counts = arg('counts', '250,500,1000,2000,4000,8000').split(',').map(Number);
const seconds = Number(arg('seconds', 30));
const modes = process.argv.includes('--no-sleep') ? [true, false] : [true];
const grounds = arg('grounds', 'flat').split(',');
const cubeSizes = arg('cubes', '0').split(',').map((c) => (c === 'mixed' ? c : Number(c)));
const shapes = arg('shapes', 'boxes').split(',');

await initPhysics();
console.log(`Node ${process.version}, ${os.cpus()[0].model}, ${seconds} game seconds per run\n`);
const rows = [];
for (const ground of grounds)
for (const cubes of cubeSizes)
for (const shape of shapes)
for (const sleep of modes) {
  for (const n of counts) {
    const world = createWorld({ blocks: n, sleep, ground, cubes, round: shape === 'mixed' });
    const pilot = createAutopilot();
    const steps = [];
    for (let i = 0; i < seconds / RULES.step; i++) {
      const p = pilot.next();
      world.steer(p.x, p.z);
      const t0 = performance.now();
      world.step();
      const physics = performance.now() - t0;
      steps.push({ physics, awake: world.counts().awake });
    }
    rows.push({ n, ground: cubes ? `${ground}, ${cubes} cubes` : ground, shapes: shape, sleep: sleep ? 'yes' : 'no', ...summarise(steps), swallowed: world.stats.swallowed, holeR: world.hole.r });
    world.free();
    console.error(`done: ${n} Blocks, ${ground}, ${shape}, sleep ${sleep}`);
  }
}
console.log(table(rows));
