// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// The prototype page: a town of Blocks and a Hole, with the frame rate on screen.
//
// Testing aids, in the address:
//   ?blocks=N     how many Blocks (default 1000)
//   ?auto=1       the Autopilot steers the Hole on an outward spiral (what the benchmarks run)
//   ?ground=flat|hills|steep|bowl   the Ground's shape (default flat)
//   ?cubes=1      the Ground is made of Ground Cubes, like a voxel world: their size (0.5, 1 or 2 m), or `mixed`
//                 for square tiles of each size
//   ?shapes=mixed|boxes       boxes, balls and cylinders (the default), or boxes only
//   ?seed=N       the layout's seed
//   ?dpr=N        drawing resolution; default min(devicePixelRatio, 2)
//   ?shadows=1    turn on shadows, to see what they cost
//   ?settle=0     start drawing at once, without letting the town settle first
//   ?garbage=N    make N thousand short-lived objects each frame, to see what garbage collection does to the frame
//                 rate (gcwatch.js)

import { initPhysics, createWorld } from '../logic/world.js';
import { createAutopilot } from '../logic/autopilot.js';
import { RULES } from '../logic/rules.js';
import { createRenderer } from './render.js';
import { listenForSteering } from './input.js';
import { createGcWatch } from './gcwatch.js';

const params = new URLSearchParams(location.search);
const num = (k, d) => (params.has(k) ? Number(params.get(k)) : d);
const settings = {
  blocks: num('blocks', 1000),
  auto: params.get('auto') === '1',
  seed: num('seed', 1),
  ground: params.get('ground') ?? 'flat',
  cubes: params.get('cubes') === 'mixed' ? 'mixed' : Number(params.get('cubes') ?? 0),
  shapes: params.get('shapes') ?? 'mixed',
  dpr: num('dpr', Math.min(devicePixelRatio, 2)),
  shadows: params.get('shadows') === '1',
  settle: params.get('settle') !== '0',
  garbage: num('garbage', 0),
};

await initPhysics();
const world = createWorld({
  blocks: settings.blocks,
  seed: settings.seed,
  ground: settings.ground,
  cubes: settings.cubes,
  round: settings.shapes !== 'boxes',
});
const hud = document.getElementById('hud');
// Let the town settle before the first frame, so it starts at rest.
let settled = '';
if (settings.settle) {
  hud.textContent = 'Settling…';
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
  const t0 = performance.now();
  const steps = world.settle();
  settled = ` · settled ${steps} steps in ${((performance.now() - t0) / 1000).toFixed(1)} s`;
}
const canvas = document.getElementById('view');
const view = createRenderer(canvas, world, settings);
view.resize();
addEventListener('resize', view.resize);
const steerByFinger = listenForSteering(canvas, view.camera, () => world.hole.y, (x, z) => world.steer(x, z));
const autopilot = settings.auto ? createAutopilot() : null;

// Measurements, kept for the on-screen line and for scripts/bench-browser.mjs (window.holeStats).
const stats = {
  settings,
  frames: [], // [{ dt, physics, draw, awake, left }] one per frame, since the last reset
  reset() {
    this.frames = [];
  },
};
window.holeStats = stats;

/** A link to this page with one setting changed. */
function link(key, value, label, here) {
  const a = document.createElement('a');
  const p = new URLSearchParams(location.search);
  if (value === null) p.delete(key);
  else p.set(key, value);
  a.href = '?' + p;
  a.textContent = label;
  if (here) a.className = 'here';
  return a;
}
const links = document.getElementById('links');
const group = (label, items) => {
  const span = document.createElement('span');
  span.className = 'group';
  span.append(label, ...items);
  links.append(span);
};
group('Blocks:', [250, 500, 1000, 2000, 4000, 8000].map((n) => link('blocks', n, n, n === settings.blocks)));
group('Ground:', ['flat', 'hills', 'steep', 'bowl'].map((g) => link('ground', g, g, g === settings.ground)));
group('Cubes:', [
  link('cubes', null, 'off', !settings.cubes),
  ...[0.5, 1, 2, 'mixed'].map((c) => link('cubes', c, c === 'mixed' ? c : `${c} m`, c === settings.cubes)),
]);
group('Shapes:', ['mixed', 'boxes'].map((g) => link('shapes', g, g, g === settings.shapes)));
group('', [link('auto', settings.auto ? null : '1', settings.auto ? 'Autopilot on' : 'Autopilot off', settings.auto)]);

let lastT = null, carry = 0;
const window5s = []; // [time, dt] over the last 5 seconds, for the lowest frame rate
let hudAt = 0;
// Slow frames in the last 10 seconds, and whether a garbage collection ran in each (gcwatch.js). A frame is slow when
// it came more than slowFrame ms after the one before; its time is the previous frame's work and the gap after it.
// Settling happens before the first frame, so it never counts.
const gc = createGcWatch();
const slowFrame = 20;
const windowMs = 10000;
const recentFrames = []; // { frame, at, dt, work, callback } for every frame in the window
stats.recentFrames = recentFrames;
let frameNo = 0;
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '–');
let sink = null; // keeps the last of ?garbage's objects alive until the next frame
let lastCallback = 0; // ms the last frame's whole callback took, all of this function
function frame(t) {
  const start = performance.now();
  requestAnimationFrame(frame);
  const dt = lastT === null ? RULES.step * 1000 : t - lastT;
  lastT = t;
  frameNo++;
  gc?.tick(frameNo);
  // This frame's dt is the gap after the previous frame's work: file it under the previous frame.
  if (frameNo > 2) recentFrames.push({ frame: frameNo - 1, at: t, dt, work: stats.frames.at(-1), callback: lastCallback });
  while (recentFrames.length && recentFrames[0].at < t - windowMs - 500) recentFrames.shift();
  if (settings.garbage) {
    const junk = [];
    for (let i = 0; i < settings.garbage * 1000; i++) junk.push({ i, s: [i, i] });
    sink = junk;
  }

  const t0 = performance.now();
  carry = Math.min(carry + dt / 1000, RULES.step * RULES.maxStepsPerFrame);
  let steps = 0;
  while (carry >= RULES.step - 1e-6) {
    steps++;
    if (autopilot) {
      const p = autopilot.next();
      world.steer(p.x, p.z);
    } else steerByFinger();
    world.step();
    carry -= RULES.step;
  }
  const t1 = performance.now();
  view.draw();
  const t2 = performance.now();

  const { left, awake } = world.counts();
  stats.frames.push({ dt, steps, physics: t1 - t0, draw: t2 - t1, awake, left });
  if (stats.frames.length > 36000) stats.frames.splice(0, 18000);
  window5s.push([t, dt]);
  while (window5s.length && window5s[0][0] < t - 5000) window5s.shift();

  if (t - hudAt > 250) {
    hudAt = t;
    const recent = stats.frames.slice(-30);
    const avg = (k) => recent.reduce((s, f) => s + f[k], 0) / recent.length;
    const fps = 1000 / avg('dt');
    const worst = 1000 / Math.max(...window5s.map(([, d]) => d));
    hud.textContent =
      `${fps.toFixed(0)} fps now · ${worst.toFixed(0)} lowest (5 s) · physics ${avg('physics').toFixed(1)} ms · ` +
      `draw ${avg('draw').toFixed(1)} ms · ${left} Blocks, ${awake} awake · ${world.stats.swallowed} Swallowed${settled}` +
      slowFramesLine(t);
  }
  lastCallback = performance.now() - start;
}
requestAnimationFrame(frame);

/**
 * The frame line's part on slow frames over the last 10 seconds. A collection's report comes a little after it runs,
 * so the window ends half a second ago.
 */
function slowFramesLine(t) {
  const judged = recentFrames.filter((f) => f.at < t - 500);
  const slowOnes = judged.filter((f) => f.dt > slowFrame);
  let line = gc
    ? ` · last 10 s: GC in ${pct(judged.filter((f) => gc.ranAfter(f.frame)).length, judged.length)} of frames, ` +
      `${pct(slowOnes.filter((f) => gc.ranAfter(f.frame)).length, slowOnes.length)} of ${slowOnes.length} slow (>${slowFrame} ms) ones`
    : ` · last 10 s: ${slowOnes.length} slow (>${slowFrame} ms) frames; GC not observable here`;
  if (slowOnes.length) {
    const avg = (get) => slowOnes.reduce((sum, f) => sum + (f.work ? get(f) : 0), 0) / slowOnes.length;
    line +=
      ` · slow frames averaged physics ${avg((f) => f.work.physics).toFixed(1)} ms in ${avg((f) => f.work.steps).toFixed(1)} ` +
      `steps, draw ${avg((f) => f.work.draw).toFixed(1)} ms, whole frame ${avg((f) => f.callback).toFixed(1)} ms, ` +
      `${Math.round(avg((f) => f.work.awake))} awake`;
  }
  return line;
}
