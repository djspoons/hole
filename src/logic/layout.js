// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// Lays out a Level's Blocks: a town of plots on a street grid. Each plot holds one kind of thing: a pile of crates,
// a stacked tower, a row of posts, or one big Block too large to Swallow at first; with round shapes, also silos of
// stacked cylinders and loose balls. Seeded, so a seed always gives
// the same Level.

import { RULES } from './rules.js';
import { groundNormal } from './ground.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PALETTE = [0xe4572e, 0x29335c, 0xf3a712, 0x669bbc, 0x8cb369, 0xbc4b51, 0x5b8e7d, 0xf4e285, 0xa8c5da, 0x9b5de5];

// Quaternion helpers, {x, y, z, w}.
const qMul = (a, b) => ({
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
});
const qYaw = (yaw) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
/** The rotation that takes straight up to the unit vector n. */
function qUpTo(n) {
  // Half-way vector method: axis = up × n, angle from up · n.
  const w = 1 + n.y;
  const q = { x: n.z, y: 0, z: -n.x, w };
  const l = Math.hypot(q.x, q.y, q.z, q.w);
  return { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l };
}
function rotate(q, v) {
  const p = qMul(qMul(q, { x: v.x, y: v.y, z: v.z, w: 0 }), { x: -q.x, y: -q.y, z: -q.z, w: q.w });
  return { x: p.x, y: p.y, z: p.z };
}

/**
 * @param {object} options
 * @param {number} options.count
 * @param {number} [options.seed]
 * @param {(x:number, z:number) => number} [options.height]  the Ground's height (ground.js); flat by default
 * @param {boolean} [options.round]  add balls and cylinders to the boxes
 * @param {boolean} [options.stepped]  the Ground is Ground Cubes: plots stay level, and each stack of Blocks stands
 *   on the highest Ground under it
 * @returns {{shape:'box'|'ball'|'cylinder', x:number,y:number,z:number, q:{x:number,y:number,z:number,w:number},
 *   sx:number,sy:number,sz:number, colour:number, level:boolean}[]} exactly `count` Blocks resting on the Ground
 *   (x, y, z is the centre), none overlapping. A ball's size is its diameter on every axis; a cylinder stands along its
 *   y axis. `level` is false for a Block on Ground Cubes whose footprint spans a ledge.
 */
export function layoutBlocks({ count, seed = 1, height = () => 0, round = false, stepped = false }) {
  const rand = mulberry32(seed);
  const pick = (xs) => xs[Math.floor(rand() * xs.length)];
  const out = [];
  const plot = 4; // metres per plot side, street included
  const lot = 3; // the buildable part of a plot
  // Spiral outwards from the centre so a smaller count gives a smaller town, not a sparse one. The plot under the
  // Hole's starting point stays empty.
  const plots = [];
  const max = Math.floor(RULES.arenaHalf / plot) - 1;
  for (let i = -max; i <= max; i++) for (let j = -max; j <= max; j++) if (i || j) plots.push([i, j]);
  plots.sort((a, b) => Math.hypot(...a) - Math.hypot(...b) || a[0] - b[0] || a[1] - b[1]);

  for (const [i, j] of plots) {
    if (out.length >= count) break;
    const cx = i * plot, cz = j * plot;
    // Each plot sits on the Ground's tangent plane at its centre, tilted with the slope.
    const n = stepped ? { x: 0, y: 1, z: 0 } : groundNormal(height, cx, cz);
    const tilt = qUpTo(n);
    // In a hollow the Ground curves up above that plane towards the plot's edges: lift the plot clear of it, so
    // nothing starts sunk into the Ground. (It then settles the last few millimetres.)
    let lift = 0;
    const h0 = height(cx, cz);
    if (!stepped) {
      for (let a = -2; a <= 2; a++)
        for (let b = -2; b <= 2; b++) {
          const dx = a * 0.8, dz = b * 0.8;
          const plane = h0 - (n.x * dx + n.z * dz) / n.y;
          lift = Math.max(lift, height(cx + dx, cz + dz) - plane);
        }
    }
    const base = { x: cx, y: h0 + lift + (lift > 0 ? 0.005 : 0), z: cz };
    const colour = pick(PALETTE);
    // (x, y, z) here are in the plot's own frame: y up from the Ground, the plot's centre at x = z = 0.
    const add = (shape, x, y, z, sx, sy, sz, yaw = 0, c = colour) => {
      if (out.length >= count) return;
      const p = rotate(tilt, { x, y, z });
      let by = base.y;
      let level = true;
      if (stepped) {
        // On Ground Cubes, stand on the highest cube top under the Block's footprint.
        const r = Math.max(sx, sz) / 2;
        by = -Infinity;
        let lowest = Infinity;
        for (let a = -2; a <= 2; a++)
          for (let b = -2; b <= 2; b++) {
            const g = height(base.x + p.x + (a * r * 0.98) / 2, base.z + p.z + (b * r * 0.98) / 2);
            by = Math.max(by, g);
            lowest = Math.min(lowest, g);
          }
        level = lowest === by;
        by += 0.002;
      }
      out.push({
        shape, x: base.x + p.x, y: by + p.y, z: base.z + p.z, q: qMul(tilt, qYaw(yaw)), sx, sy, sz, colour: c, level,
      });
    };
    const kind = rand();
    if (round && kind < 0.15) {
      // Silos: columns of stacked cylinders, which topple like the towers.
      const d = pick([0.6, 0.7]), h = 0.5;
      const layers = 3 + Math.floor(rand() * 4);
      for (let y = 0; y < layers; y++)
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
          add('cylinder', a * 0.6, h / 2 + y * h, b * 0.6, d * 0.98, h * 0.98, d * 0.98);
    } else if (round && kind < 0.3) {
      // Balls, spaced apart: on a slope they roll off down it.
      for (let k = 0; k < 9; k++) {
        const d = 0.35 + rand() * 0.45;
        add('ball', ((k % 3) - 1) * 1, d / 2, (Math.floor(k / 3) - 1) * 1, d, d, d, 0, pick(PALETTE));
      }
    } else if (kind < (round ? 0.6 : 0.4)) {
      // A tower: a grid of cubes stacked in layers, the shape a building falls apart into.
      const s = pick([0.5, 0.6, 0.75]);
      const k = Math.max(1, Math.floor(lot / s / 1.6));
      const layers = 2 + Math.floor(rand() * 5);
      for (let y = 0; y < layers; y++)
        for (let a = 0; a < k; a++)
          for (let b = 0; b < k; b++)
            add('box', (a - (k - 1) / 2) * s, s / 2 + y * s, (b - (k - 1) / 2) * s, s * 0.98, s * 0.98, s * 0.98);
    } else if (kind < (round ? 0.78 : 0.7)) {
      // Loose crates (and, with round shapes, barrels standing on end), scattered with room to spare.
      for (let k = 0; k < 9; k++) {
        const s = 0.3 + rand() * 0.4;
        const gx = ((k % 3) - 1) * 0.9, gz = (Math.floor(k / 3) - 1) * 0.9;
        if (round && rand() < 0.4) add('cylinder', gx, s * 0.6, gz, s * 0.8, s * 1.2, s * 0.8, 0, pick(PALETTE));
        else add('box', gx, s / 2, gz, s, s, s, rand() * Math.PI, pick(PALETTE));
      }
    } else if (kind < 0.9) {
      // Posts: tall and thin, they topple.
      for (let k = 0; k < 4; k++) {
        const h = 1 + rand();
        add(round && k % 2 ? 'cylinder' : 'box', (k % 2 ? 1 : -1) * 0.9, h / 2, (k < 2 ? 1 : -1) * 0.9, 0.25, h, 0.25);
      }
    } else {
      // One big Block, too large for the Hole until it has grown.
      const w = 2 + rand() * 0.8, h = 1.5 + rand() * 2;
      if (round && rand() < 0.5) add('cylinder', 0, h / 2, 0, w, h, w);
      else add('box', 0, h / 2, 0, w, h, w * 0.8);
    }
  }
  return out;
}
