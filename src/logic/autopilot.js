// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// The Autopilot steers the Hole for benchmarks: an outward spiral from the centre, so the Hole keeps meeting new
// Blocks and keeps Swallowing, the busiest the physics gets. The same path in Node and in the page.

import { RULES } from './rules.js';

export function createAutopilot({ spacing = 3, speed = RULES.holeSpeed * 0.8 } = {}) {
  const b = spacing / (2 * Math.PI);
  let theta = Math.PI; // start a little way out, so the radius isn't zero
  return {
    /** Advances one step; returns where the Hole should head. */
    next() {
      const r = b * theta;
      theta += (speed * RULES.step) / Math.hypot(r, b);
      const lim = RULES.arenaHalf - 2;
      if (b * theta > lim) theta = Math.PI;
      return { x: Math.cos(theta) * b * theta, z: Math.sin(theta) * b * theta };
    },
  };
}
