// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// The shape of the Ground: its height at any point. `flat` is level everywhere; `hills` rolls gently, so balls and
// cylinders roll into the hollows while boxes stay put; `steep` is hills twice as high, where balls and cylinders roll far; `bowl` slopes up from the centre on every side, so whatever
// rolls ends up in the middle. All but `steep` are gentle on purpose: boxes (friction 0.6) hold on their slopes.
//
// The page draws the same shape on the GPU, so each Ground also gives its height function as GLSL (render.js).
//
// Any of them can be made of Ground Cubes instead, like a voxel world: the Ground is then columns of cubes on a grid,
// each as tall as the smooth Ground at the column's centre, rounded to whole cubes.

export const GROUNDS = {
  flat: { height: () => 0, glsl: 'return 0.0;' },
  hills: {
    // Two crossing waves, about 16 m from hollow to hollow and up to 1.2 m from hollow to crest.
    height: (x, z) => 0.6 * Math.sin(x * 0.4) * Math.cos(z * 0.35) + 0.25 * Math.sin((x + z) * 0.21),
    glsl: 'return 0.6 * sin(p.x * 0.4) * cos(p.y * 0.35) + 0.25 * sin((p.x + p.y) * 0.21);',
  },
  steep: {
    // The same waves as hills, twice as high: up to about 3.4 m from hollow to crest, and slopes up to about 32°, right
    // where boxes would start to slide (friction holds them to about 31°). Balls and cylinders roll a long way.
    height: (x, z) => 1.2 * Math.sin(x * 0.4) * Math.cos(z * 0.35) + 0.5 * Math.sin((x + z) * 0.21),
    glsl: 'return 1.2 * sin(p.x * 0.4) * cos(p.y * 0.35) + 0.5 * sin((p.x + p.y) * 0.21);',
  },
  bowl: {
    // 0.32 m higher 10 m out, 5 m higher at the middle of the Arena's sides (40 m out), about 14° steep there.
    height: (x, z) => 0.0032 * (x * x + z * z),
    glsl: 'return 0.0032 * dot(p, p);',
  },
};

/** The Ground Cube sizes that `mixed` uses, and the side of the square tiles each size fills. */
export const MIXED_SIZES = [0.5, 1, 2];
export const MIXED_TILE = 8;

/**
 * How big the Ground Cubes are at each point.
 * @param {number|'mixed'|0} cubes  one size for the whole Ground, `mixed` for square tiles of different sizes, or 0
 *   for smooth Ground
 * @returns {((x:number, z:number) => number) | null}  null for smooth Ground
 */
export function cubeSizer(cubes) {
  if (!cubes) return null;
  if (cubes !== 'mixed') return () => cubes;
  return (x, z) => MIXED_SIZES[mixedIndex(Math.floor(x / MIXED_TILE), Math.floor(z / MIXED_TILE))];
}
// Which size a tile gets: a fixed scramble of the tile's coordinates, the same in GLSL (all whole numbers).
function mixedIndex(tx, tz) {
  const v = tx * 7 + tz * 3 + Math.floor(tx / 3) * 5 + Math.floor(tz / 2) * 4;
  return ((v % 3) + 3) % 3;
}

/**
 * @param {string} kind  flat, hills or bowl
 * @param {number|'mixed'|0} [cubes]  Ground Cubes' size (see cubeSizer); 0 (the default) for smooth Ground
 * @returns {(x:number, z:number) => number}
 */
export function groundHeight(kind, cubes = 0) {
  const g = GROUNDS[kind];
  if (!g) throw new Error(`unknown ground ${kind}`);
  const size = cubeSizer(cubes);
  if (!size) return g.height;
  return (x, z) => {
    const c = size(x, z);
    const cx = (Math.floor(x / c) + 0.5) * c, cz = (Math.floor(z / c) + 0.5) * c;
    return Math.round(g.height(cx, cz) / c) * c;
  };
}

/** The same as groundHeight, as GLSL: defines float groundHeight(vec2 p), p being (x, z). */
export function groundHeightGlsl(kind, cubes = 0) {
  const raw = `float smoothHeight(vec2 p) { ${GROUNDS[kind].glsl} }`;
  if (!cubes) return `${raw}\nfloat groundHeight(vec2 p) { return smoothHeight(p); }`;
  const size =
    cubes === 'mixed'
      ? `vec2 t = floor(p / ${MIXED_TILE.toFixed(1)});
  float v = t.x * 7.0 + t.y * 3.0 + floor(t.x / 3.0) * 5.0 + floor(t.y / 2.0) * 4.0;
  float i = mod(v, 3.0);
  float c = i < 0.5 ? ${MIXED_SIZES[0].toFixed(4)} : i < 1.5 ? ${MIXED_SIZES[1].toFixed(4)} : ${MIXED_SIZES[2].toFixed(4)};`
      : `float c = ${cubes.toFixed(4)};`;
  return `${raw}
float groundHeight(vec2 p) {
  ${size}
  vec2 centre = (floor(p / c) + 0.5) * c;
  return floor(smoothHeight(centre) / c + 0.5) * c;
}`;
}

/**
 * Every column of Ground Cubes within `half` metres of the centre, for the physics and the drawing to share.
 * Each has its corner (x0, z0), size, top, and for each side the lowest top of the Ground just across it (several
 * smaller columns can border one side, so it samples along the side).
 * @returns {{x0:number, z0:number, size:number, top:number, sides:{nx:number, nz:number, low:number}[]}[]}
 */
export function cubeColumns(height, cubes, half) {
  const size = cubeSizer(cubes);
  const out = [];
  const smallest = cubes === 'mixed' ? Math.min(...MIXED_SIZES) : cubes;
  const tile = cubes === 'mixed' ? MIXED_TILE : 2 * half;
  // Walk tile by tile, the tiles lined up with cubeSizer's (on multiples of the tile size), clipped to the square; in
  // each tile, every column of that tile's size.
  const first = Math.floor(-half / tile) * tile;
  for (let tx = first; tx < half; tx += tile)
    for (let tz = first; tz < half; tz += tile) {
      const c = size(tx + 0.001, tz + 0.001);
      const x1 = Math.min(tx + tile, half) - 1e-9, z1 = Math.min(tz + tile, half) - 1e-9;
      for (let x0 = Math.max(tx, Math.floor(-half / c) * c); x0 < x1; x0 += c)
        for (let z0 = Math.max(tz, Math.floor(-half / c) * c); z0 < z1; z0 += c) {
          const top = height(x0 + c / 2, z0 + c / 2);
          const sides = [];
          for (const [nx, nz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
            let low = Infinity;
            for (let k = smallest / 2; k < c; k += smallest) {
              const x = nx ? (nx < 0 ? x0 - 0.01 : x0 + c + 0.01) : x0 + k;
              const z = nz ? (nz < 0 ? z0 - 0.01 : z0 + c + 0.01) : z0 + k;
              low = Math.min(low, height(x, z));
            }
            sides.push({ nx, nz, low });
          }
          out.push({ x0, z0, size: c, top, sides });
        }
    }
  return out;
}

/** The unit normal of the Ground at (x, z), by finite differences. */
export function groundNormal(h, x, z, e = 0.05) {
  const dx = (h(x + e, z) - h(x - e, z)) / (2 * e);
  const dz = (h(x, z + e) - h(x, z - e)) / (2 * e);
  const l = Math.hypot(dx, 1, dz);
  return { x: -dx / l, y: 1 / l, z: -dz / l };
}
