// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// The prototype page: a town of Blocks and a Hole, with the frame rate on screen.
//
// Testing aids, in the address:
//   ?blocks=N     how many Blocks (default 1000)
//   ?auto=1       the Autopilot steers the Hole on an outward spiral (what the benchmarks run)
//   ?seed=N       the layout's seed
//   ?dpr=N        drawing resolution; default min(devicePixelRatio, 2)
//   ?shadows=1    turn on shadows, to see what they cost

import { initPhysics, createWorld } from '../logic/world.js';
import { createAutopilot } from '../logic/autopilot.js';
import { RULES } from '../logic/rules.js';
import { createRenderer } from './render.js';
import { listenForSteering } from './input.js';

const params = new URLSearchParams(location.search);
const num = (k, d) => (params.has(k) ? Number(params.get(k)) : d);
const settings = {
  blocks: num('blocks', 1000),
  auto: params.get('auto') === '1',
  seed: num('seed', 1),
  dpr: num('dpr', Math.min(devicePixelRatio, 2)),
  shadows: params.get('shadows') === '1',
};

await initPhysics();
const world = createWorld({ blocks: settings.blocks, seed: settings.seed });
const canvas = document.getElementById('view');
const view = createRenderer(canvas, world, settings);
view.resize();
addEventListener('resize', view.resize);
const steerByFinger = listenForSteering(canvas, view.camera, (x, z) => world.steer(x, z));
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

const hud = document.getElementById('hud');
for (const n of [250, 500, 1000, 2000, 4000, 8000]) {
  const a = document.createElement('a');
  const p = new URLSearchParams(location.search);
  p.set('blocks', n);
  a.href = '?' + p;
  a.textContent = n;
  if (n === settings.blocks) a.className = 'here';
  document.getElementById('counts').append(a);
}
const auto = document.getElementById('auto');
{
  const p = new URLSearchParams(location.search);
  if (settings.auto) p.delete('auto');
  else p.set('auto', '1');
  auto.href = '?' + p;
  auto.textContent = settings.auto ? 'Autopilot on' : 'Autopilot off';
}

let lastT = null, carry = 0;
const window5s = []; // [time, dt] over the last 5 seconds, for the lowest frame rate
let hudAt = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const dt = lastT === null ? RULES.step * 1000 : t - lastT;
  lastT = t;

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
      `draw ${avg('draw').toFixed(1)} ms · ${left} Blocks, ${awake} awake · ${world.stats.swallowed} Swallowed`;
  }
}
requestAnimationFrame(frame);
