// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// The shape of the Ground: its height at any point. `flat` is level everywhere; `hills` rolls gently, so balls and
// cylinders roll into the hollows while boxes stay put; `bowl` slopes up from the centre on every side, so whatever
// rolls ends up in the middle. Gentle on purpose: boxes (friction 0.6) hold on any slope here.
//
// The page draws the same shape on the GPU, so each Ground also gives its height function as GLSL (render.js).

export const GROUNDS = {
  flat: { height: () => 0, glsl: 'return 0.0;' },
  hills: {
    // Two crossing waves, about 16 m from hollow to hollow and up to 1.2 m from hollow to crest.
    height: (x, z) => 0.6 * Math.sin(x * 0.4) * Math.cos(z * 0.35) + 0.25 * Math.sin((x + z) * 0.21),
    glsl: 'return 0.6 * sin(p.x * 0.4) * cos(p.y * 0.35) + 0.25 * sin((p.x + p.y) * 0.21);',
  },
  bowl: {
    // 0.32 m higher 10 m out, 5 m higher at the middle of the Arena's sides (40 m out), about 14° steep there.
    height: (x, z) => 0.0032 * (x * x + z * z),
    glsl: 'return 0.0032 * dot(p, p);',
  },
};

/** @returns {(x:number, z:number) => number} */
export function groundHeight(kind) {
  const g = GROUNDS[kind];
  if (!g) throw new Error(`unknown ground ${kind}`);
  return g.height;
}

/** The unit normal of the Ground at (x, z), by finite differences. */
export function groundNormal(h, x, z, e = 0.05) {
  const dx = (h(x + e, z) - h(x - e, z)) / (2 * e);
  const dz = (h(x, z + e) - h(x, z - e)) / (2 * e);
  const l = Math.hypot(dx, 1, dz);
  return { x: -dx / l, y: 1 / l, z: -dz / l };
}
