// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// Lays out a Level's Blocks: a town of plots on a street grid. Each plot holds one kind of thing: a pile of crates,
// a stacked tower, a row of posts, or one big Block too large to Swallow at first. Seeded, so a seed always gives
// the same Level.

import { RULES } from './rules.js';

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

/**
 * @returns {{x:number,y:number,z:number,yaw:number,sx:number,sy:number,sz:number,colour:number}[]} exactly `count`
 *   Blocks, resting on the Ground (y is the centre), none overlapping.
 */
export function layoutBlocks({ count, seed = 1 }) {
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
    const colour = pick(PALETTE);
    const kind = rand();
    const add = (x, y, z, sx, sy, sz, yaw = 0, c = colour) => {
      if (out.length < count) out.push({ x, y, z, yaw, sx, sy, sz, colour: c });
    };
    if (kind < 0.4) {
      // A tower: a grid of cubes stacked in layers, the shape a building falls apart into.
      const s = pick([0.5, 0.6, 0.75]);
      const n = Math.max(1, Math.floor(lot / s / 1.6));
      const layers = 2 + Math.floor(rand() * 5);
      for (let y = 0; y < layers; y++)
        for (let a = 0; a < n; a++)
          for (let b = 0; b < n; b++)
            add(cx + (a - (n - 1) / 2) * s, s / 2 + y * s, cz + (b - (n - 1) / 2) * s, s * 0.98, s * 0.98, s * 0.98);
    } else if (kind < 0.7) {
      // Loose crates, scattered with room to spare.
      for (let k = 0; k < 9; k++) {
        const s = 0.3 + rand() * 0.4;
        const gx = (k % 3) - 1, gz = Math.floor(k / 3) - 1;
        add(cx + gx * 0.9, s / 2, cz + gz * 0.9, s, s, s, rand() * Math.PI, pick(PALETTE));
      }
    } else if (kind < 0.9) {
      // Posts: tall and thin, they topple.
      for (let k = 0; k < 4; k++) {
        const h = 1 + rand();
        add(cx + (k % 2 ? 1 : -1) * 0.9, h / 2, cz + (k < 2 ? 1 : -1) * 0.9, 0.25, h, 0.25);
      }
    } else {
      // One big Block, too large for the Hole until it has grown.
      const w = 2 + rand() * 0.8, h = 1.5 + rand() * 2;
      add(cx, h / 2, cz, w, h, w * 0.8);
    }
  }
  return out;
}
