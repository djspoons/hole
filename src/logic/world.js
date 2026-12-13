// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// One Level's simulation: the Ground, the Blocks on it, and the Hole that moves across it and swallows them.
// Headless: no DOM, no drawing, so it runs in Node for tests and benchmarks and in the page for play.
//
// Physics is Rapier (3D, compiled to WebAssembly). The Ground is solid everywhere; the Hole is not a gap in it.
// Instead, a Block that fits through the Hole and whose centre is over it stops colliding with the Ground (it joins
// the Falling group) and collides with the Rim instead: a ring of walls, moving with the Hole, that lines the shaft
// below the Ground. The Rim's top edge is level with the Ground, so a Block half over the edge tips in over it rather
// than dropping straight through. A Block that sinks below the Swallow Depth is Swallowed: removed from the world.

import RAPIER from '@dimforge/rapier3d-compat';
import { RULES } from './rules.js';
import { layoutBlocks } from './layout.js';
import { groundHeight, cubeColumns } from './ground.js';

// The Ground as a triangle mesh over a square grid of `cell`-metre squares, `half` metres from the centre to each edge.
function groundMesh(height, half, cell) {
  const n = Math.ceil((2 * half) / cell);
  const vertices = new Float32Array((n + 1) * (n + 1) * 3);
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) {
      const x = -half + i * cell, z = -half + j * cell, k = (i * (n + 1) + j) * 3;
      vertices[k] = x;
      vertices[k + 1] = height(x, z);
      vertices[k + 2] = z;
    }
  const indices = new Uint32Array(n * n * 6);
  let k = 0;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const a = i * (n + 1) + j, b = a + n + 1;
      // Wound so the faces look up (+y).
      indices.set([a, a + 1, b, b, a + 1, b + 1], k);
      k += 6;
    }
  return RAPIER.ColliderDesc.trimesh(vertices, indices);
}

// The Ground as Ground Cubes: one voxel collider per cube size (Rapier's voxel shape smooths over the edges between
// neighbouring voxels, so a Block slides across level cubes without catching). Each column is filled from its top
// down to the lowest top just across its sides, so every face that shows is solid; nothing can reach below that.
function groundVoxels(height, half, cubes) {
  const bySize = new Map();
  for (const col of cubeColumns(height, cubes, half)) {
    const c = col.size;
    if (!bySize.has(c)) bySize.set(c, []);
    const coords = bySize.get(c);
    const i = Math.round(col.x0 / c), j = Math.round(col.z0 / c), t = Math.round(col.top / c);
    const low = Math.floor(Math.min(...col.sides.map((s) => s.low)) / c + 1e-6);
    for (let k = Math.min(low, t - 1); k < t; k++) coords.push(i, k, j);
  }
  return [...bySize].map(([c, coords]) => RAPIER.ColliderDesc.voxels(new Int32Array(coords), { x: c, y: c, z: c }));
}

function smallestFaceHalfDiagonal(a, b, c) {
  const [x, y] = [a, b, c].sort((p, q) => p - q);
  return Math.hypot(x, y) / 2;
}

let ready = null;
/** Loads the physics engine's WebAssembly. Await once before createWorld. */
export function initPhysics() {
  ready ??= RAPIER.init();
  return ready;
}

// Collision groups: the high 16 bits say which groups a collider is in, the low 16 which groups it collides with.
const GROUND = 1, BLOCK = 2, FALLING = 4, RIM = 8;
const groups = (member, filter) => ((member << 16) | filter) >>> 0;
const GROUND_GROUPS = groups(GROUND, BLOCK);
const BLOCK_GROUPS = groups(BLOCK, GROUND | BLOCK | FALLING);
const FALLING_GROUPS = groups(FALLING, BLOCK | FALLING | RIM);
const RIM_GROUPS = groups(RIM, FALLING);

/**
 * @param {object} options
 * @param {number} options.blocks  how many Blocks to lay out
 * @param {number} [options.seed]  layout seed; the same seed gives the same Level
 * @param {'flat'|'hills'|'steep'|'bowl'} [options.ground]  the Ground's shape (ground.js)
 * @param {number|'mixed'|false} [options.cubes]  make the Ground of Ground Cubes, like a voxel world: their size in
 *   metres, or `mixed` for tiles of different sizes (ground.js). true means RULES.groundCube.
 * @param {boolean} [options.round]  add balls and cylinders to the town
 * @param {object[]} [options.layout]  the Blocks themselves, as layoutBlocks returns them, in place of a laid-out
 *   town (for tests)
 * @param {boolean} [options.sleep]  let Blocks at rest sleep (the default). false keeps every Block awake: the
 *   benchmarks' worst case, as if everything in the Level were moving at once.
 */
export function createWorld({ blocks: count, seed = 1, ground = 'flat', cubes = false, round = false, layout, sleep = true }) {
  if (cubes === true) cubes = RULES.groundCube;
  const height = groundHeight(ground, cubes || 0);
  const world = new RAPIER.World({ x: 0, y: -RULES.gravity, z: 0 });
  world.timestep = RULES.step;

  const half = RULES.arenaHalf;
  const groundDescs = cubes
    ? groundVoxels(height, half + 20, cubes)
    : ground === 'flat'
      ? [RAPIER.ColliderDesc.cuboid(half + 20, 1, half + 20).setTranslation(0, -1, 0)]
      : [groundMesh(height, half + 20, RULES.groundCell)];
  for (const d of groundDescs) world.createCollider(d.setFriction(RULES.friction).setCollisionGroups(GROUND_GROUPS));

  // r is the Hole's radius now; it grows towards targetR (growEase), so swallowing something big doesn't make it jump.
  const hole = { x: 0, y: height(0, 0), z: 0, r: RULES.holeStartRadius, targetR: RULES.holeStartRadius, targetX: 0, targetZ: 0 };
  const rimBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, hole.y, 0),
  );
  // The Rim: rimSegments walls round the shaft, and a floor, all made once and resized as the Hole grows.
  const rimColliders = [];
  const rimSpots = []; // each wall's centre, relative to the Hole's centre, and the height of its top
  const wallHeight = RULES.holeDepth + RULES.wallReach;
  function buildRim() {
    const n = RULES.rimSegments;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      // The wall's long side runs along the tangent: rotate it about y so its local x axis is the tangent.
      const yaw = -a + Math.PI / 2;
      // Each wall reaches wallReach below the shaft's floor too: on sloping Ground a wall's top can sit higher than
      // the Hole's centre, and its bottom must still meet the floor, or a Block could slip out under it.
      const desc = RAPIER.ColliderDesc.cuboid(1, wallHeight / 2, RULES.rimThickness / 2)
        .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
        // Frictionless, or the moving Rim drags whatever rests on its top edge along with the Hole.
        .setFriction(0)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setCollisionGroups(RIM_GROUPS);
      rimColliders.push(world.createCollider(desc, rimBody));
      rimSpots.push({ a, x: 0, z: 0, top: hole.y });
    }
    const floor = RAPIER.ColliderDesc.cuboid(1, 0.5, 1)
      .setTranslation(0, -RULES.holeDepth - 0.5, 0)
      .setCollisionGroups(RIM_GROUPS);
    rimColliders.push(world.createCollider(floor, rimBody));
    resizeRim();
    for (const spot of rimSpots) spot.top = height(hole.x + spot.x, hole.z + spot.z);
  }
  /** Fits the Rim to the Hole's radius: each wall moved out and widened, the floor widened. */
  function resizeRim() {
    const n = RULES.rimSegments, t = RULES.rimThickness, r = hole.r;
    const halfWidth = (r + t) * Math.tan(Math.PI / n);
    for (let i = 0; i < n; i++) {
      const spot = rimSpots[i];
      spot.x = Math.cos(spot.a) * (r + t / 2);
      spot.z = Math.sin(spot.a) * (r + t / 2);
      rimColliders[i].setHalfExtents({ x: halfWidth, y: wallHeight / 2, z: t / 2 });
      rimColliders[i].setTranslationWrtParent({ x: spot.x, y: spot.top - hole.y - wallHeight / 2, z: spot.z });
    }
    rimColliders[n].setHalfExtents({ x: r + t, y: 0.5, z: r + t });
  }
  buildRim();

  /** @type {{id:number, body:any, size:{x:number,y:number,z:number}, fits:boolean, falling:boolean, colour:number, swallowed:boolean}[]} */
  const blocks = [];
  for (const spec of layout ?? layoutBlocks({ count, seed, height, round, stepped: cubes })) {
    const shape = spec.shape ?? 'box';
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(spec.x, spec.y, spec.z)
        .setRotation(spec.q ?? { x: 0, y: Math.sin((spec.yaw ?? 0) / 2), z: 0, w: Math.cos((spec.yaw ?? 0) / 2) })
        // Rapier has no rolling resistance, so a ball in a hollow would rock for ever: damp its spin (and a little of
        // its speed) instead.
        .setAngularDamping(shape === 'box' ? 0 : RULES.rollDamping)
        .setLinearDamping(shape === 'box' ? 0 : RULES.rollDamping / 4)
        .setCanSleep(sleep),
    );
    const desc =
      shape === 'ball'
        ? RAPIER.ColliderDesc.ball(spec.sx / 2)
        : shape === 'cylinder'
          ? RAPIER.ColliderDesc.cylinder(spec.sy / 2, spec.sx / 2)
          : RAPIER.ColliderDesc.cuboid(spec.sx / 2, spec.sy / 2, spec.sz / 2);
    const collider = world.createCollider(
      desc
        .setDensity(1)
        .setFriction(RULES.friction)
        .setRestitution(0.05)
        .setCollisionGroups(BLOCK_GROUPS),
      body,
    );
    blocks.push({
      id: blocks.length,
      shape,
      body,
      collider,
      size: { x: spec.sx, y: spec.sy, z: spec.sz },
      // Half the diagonal of its smallest face: the narrowest way it could go through the Hole.
      footprint: shape === 'box' ? smallestFaceHalfDiagonal(spec.sx, spec.sy, spec.sz) : spec.sx / 2,
      volume:
        shape === 'ball'
          ? (Math.PI / 6) * spec.sx ** 3
          : shape === 'cylinder'
            ? (Math.PI / 4) * spec.sx ** 2 * spec.sy
            : spec.sx * spec.sy * spec.sz,
      falling: false,
      swallowed: false,
      colour: spec.colour,
      level: spec.level !== false,
    });
  }
  // Rapier makes each new body awake, and wakes a body when it finds a new contact. A laid-out Level starts at rest,
  // so after one step (which finds every resting contact) each Block sleeps until something disturbs it.
  if (sleep) {
    world.step();
    // On sloping Ground, balls are left awake to roll downhill and settle.
    // On Ground Cubes, a Block laid out hanging over a ledge is left awake too, to tip off it if it will.
    for (const b of blocks) if (((ground === 'flat' && !cubes) || b.shape !== 'ball') && b.level) b.body.sleep();
  }

  // Every Block's position, and whether it is awake, as of the last step. A sleeping Block doesn't move, so only the
  // awake ones are read back from Rapier each step: reading a position makes a new object, and thousands of them a
  // step kept the garbage collector busy enough to stutter.
  const pos = new Float64Array(blocks.length * 3);
  const awake = new Uint8Array(blocks.length);
  function readBack(b) {
    const p = b.body.translation(), k = b.id * 3;
    pos[k] = p.x;
    pos[k + 1] = p.y;
    pos[k + 2] = p.z;
  }
  for (const b of blocks) readBack(b);
  /** Where a Block was at the end of the last step, without asking Rapier. */
  const positionOf = (b) => ({ x: pos[b.id * 3], y: pos[b.id * 3 + 1], z: pos[b.id * 3 + 2] });
  // After each step. Rapier can move a Block it put to sleep by hand (with sleep(), above) when an awake one presses
  // on it, without waking it, and a sleeping Block has no contact with the Ground: it sinks into the Ground and then
  // pops out, or falls through. So a sleeping Block that is moving is woken.
  function track() {
    for (const b of blocks) {
      if (b.swallowed) continue;
      let up = !b.body.isSleeping();
      if (!up && b.body.isMoving()) {
        b.body.wakeUp();
        up = true;
      }
      awake[b.id] = up ? 1 : 0;
      if (up) readBack(b);
    }
  }
  track();

  const stats = { swallowed: 0, swallowedVolume: 0, lost: 0, steps: 0 };

  function moveHole() {
    if (hole.r < hole.targetR) {
      hole.r = Math.min(hole.targetR, hole.r + (hole.targetR - hole.r) * (1 - Math.exp(-RULES.step / RULES.growEase)) + 1e-4);
      resizeRim();
    }
    const dx = hole.targetX - hole.x, dz = hole.targetZ - hole.z;
    const d = Math.hypot(dx, dz);
    const max = RULES.holeSpeed * RULES.step;
    if (d > max) {
      hole.x += (dx / d) * max;
      hole.z += (dz / d) * max;
    } else {
      hole.x = hole.targetX;
      hole.z = hole.targetZ;
    }
    const lim = half - hole.r;
    hole.x = Math.max(-lim, Math.min(lim, hole.x));
    hole.z = Math.max(-lim, Math.min(lim, hole.z));
    // The Rim's body sits at Ground level under the Hole's centre. On sloping Ground each wall is raised or lowered
    // so its top meets the Ground where the wall is: its top edge then follows the Ground round the Hole's edge.
    // Both move up or down at most rimClimb metres a second, so a step in Ground Cubes doesn't jolt the Rim (a jolt
    // flings whatever is in the shaft).
    const climb = RULES.rimClimb * RULES.step;
    const toward = (y, target) => y + Math.max(-climb, Math.min(climb, target - y));
    hole.y = toward(hole.y, height(hole.x, hole.z));
    rimBody.setNextKinematicTranslation({ x: hole.x, y: hole.y, z: hole.z });
    if (ground !== 'flat' || cubes) {
      for (let i = 0; i < rimSpots.length; i++) {
        const spot = rimSpots[i];
        spot.top = toward(spot.top ?? hole.y, height(hole.x + spot.x, hole.z + spot.z));
        const y = spot.top - hole.y - (RULES.holeDepth + RULES.wallReach) / 2;
        rimColliders[i].setTranslationWrtParent({ x: spot.x, y, z: spot.z });
      }
    }
  }

  // Which Blocks are Falling: those that fit through the Hole with their centre over it. A Falling Block that
  // slides back out from over the Hole while still at Ground level stands on the Ground again.
  function sortFalling() {
    const r = hole.r;
    for (const b of blocks) {
      if (b.swallowed) continue;
      const k = b.id * 3, x = pos[k], y = pos[k + 1], z = pos[k + 2];
      const dx = x - hole.x, dz = z - hole.z;
      const over = dx * dx + dz * dz < r * r;
      if (!b.falling && over && b.footprint < r) {
        b.falling = true;
        b.collider.setCollisionGroups(FALLING_GROUPS);
        b.body.wakeUp();
        awake[b.id] = 1;
      } else if (b.falling && !over && y - height(x, z) > Math.min(b.size.x, b.size.y, b.size.z) / 2 - 0.02) {
        b.falling = false;
        b.collider.setCollisionGroups(BLOCK_GROUPS);
        b.body.wakeUp();
        awake[b.id] = 1;
      }
    }
  }

  function swallow() {
    const swallowedNow = [];
    for (const b of blocks) {
      if (b.swallowed || !awake[b.id]) continue;
      const y = pos[b.id * 3 + 1];
      if (!b.falling) {
        // Off the edge of the world (rolled off the Ground's end): gone, but not Swallowed.
        if (y < RULES.lostBelow) {
          b.swallowed = true;
          b.lost = true;
          world.removeRigidBody(b.body);
          b.body = b.collider = null;
          stats.lost++;
        }
        continue;
      }
      if (y < hole.y - RULES.swallowDepth) {
        b.swallowed = true;
        world.removeRigidBody(b.body);
        b.body = null;
        b.collider = null;
        stats.swallowed++;
        stats.swallowedVolume += b.volume;
        swallowedNow.push(b);
      }
    }
    if (swallowedNow.length) {
      // The Hole grows with what it has swallowed: its area grows in step with the volume.
      const area = Math.PI * RULES.holeStartRadius ** 2 + stats.swallowedVolume * RULES.growthPerVolume;
      hole.targetR = Math.min(RULES.holeMaxRadius, Math.sqrt(area / Math.PI));
    }
    return swallowedNow;
  }

  return {
    blocks,
    hole,
    ground,
    cubes,
    height,
    stats,
    positionOf,
    /** Where the Hole heads; it moves there at holeSpeed. */
    steer(x, z) {
      hole.targetX = x;
      hole.targetZ = z;
    },
    /** One fixed step of RULES.step seconds. Returns the Blocks Swallowed in it. */
    step() {
      moveHole();
      sortFalling();
      world.step();
      track();
      stats.steps++;
      return swallow();
    },
    /**
     * Runs the physics with the Hole standing still until few enough Blocks are moving (RULES.settledShare), or for
     * RULES.settleSeconds of game time. Returns how many steps it took.
     */
    settle() {
      const max = RULES.settleSeconds / RULES.step;
      const enough = Math.max(20, blocks.length * RULES.settledShare);
      let n = 0;
      while (n < max && this.counts().awake > enough) {
        this.step();
        n++;
      }
      stats.steps -= n;
      return n;
    },
    /** How many Blocks are still in play, and how many of those are awake (moving, so costing physics time). */
    counts() {
      let left = 0, moving = 0;
      for (const b of blocks) {
        if (b.swallowed) continue;
        left++;
        if (awake[b.id]) moving++;
      }
      return { left, awake: moving };
    },
    free() {
      world.free();
    },
  };
}
