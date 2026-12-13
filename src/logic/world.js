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
 * @param {object[]} [options.layout]  the Blocks themselves, as layoutBlocks returns them, in place of a laid-out
 *   town (for tests)
 * @param {boolean} [options.sleep]  let Blocks at rest sleep (the default). false keeps every Block awake: the
 *   benchmarks' worst case, as if everything in the Level were moving at once.
 */
export function createWorld({ blocks: count, seed = 1, layout, sleep = true }) {
  const world = new RAPIER.World({ x: 0, y: -RULES.gravity, z: 0 });
  world.timestep = RULES.step;

  const half = RULES.arenaHalf;
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(half + 20, 1, half + 20)
      .setTranslation(0, -1, 0)
      .setFriction(RULES.friction)
      .setCollisionGroups(GROUND_GROUPS),
  );

  const hole = { x: 0, z: 0, r: RULES.holeStartRadius, targetX: 0, targetZ: 0 };
  const rimBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0, 0));
  let rimColliders = [];
  let rimRadius = 0;
  function buildRim() {
    for (const c of rimColliders) world.removeCollider(c, false);
    rimColliders = [];
    const n = RULES.rimSegments, t = RULES.rimThickness, depth = RULES.holeDepth;
    const r = hole.r;
    const halfWidth = (r + t) * Math.tan(Math.PI / n);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const cx = Math.cos(a) * (r + t / 2), cz = Math.sin(a) * (r + t / 2);
      // The wall's long side runs along the tangent: rotate it about y so its local x axis is the tangent.
      const yaw = -a + Math.PI / 2;
      const desc = RAPIER.ColliderDesc.cuboid(halfWidth, depth / 2, t / 2)
        .setTranslation(cx, -depth / 2, cz)
        .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
        // Frictionless, or the moving Rim drags whatever rests on its top edge along with the Hole.
        .setFriction(0)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setCollisionGroups(RIM_GROUPS);
      rimColliders.push(world.createCollider(desc, rimBody));
    }
    const floor = RAPIER.ColliderDesc.cuboid(r + t, 0.5, r + t)
      .setTranslation(0, -depth - 0.5, 0)
      .setCollisionGroups(RIM_GROUPS);
    rimColliders.push(world.createCollider(floor, rimBody));
    rimRadius = r;
  }
  buildRim();

  /** @type {{id:number, body:any, size:{x:number,y:number,z:number}, fits:boolean, falling:boolean, colour:number, swallowed:boolean}[]} */
  const blocks = [];
  for (const spec of layout ?? layoutBlocks({ count, seed })) {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(spec.x, spec.y, spec.z)
        .setRotation({ x: 0, y: Math.sin(spec.yaw / 2), z: 0, w: Math.cos(spec.yaw / 2) })
        .setCanSleep(sleep),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(spec.sx / 2, spec.sy / 2, spec.sz / 2)
        .setDensity(1)
        .setFriction(RULES.friction)
        .setRestitution(0.05)
        .setCollisionGroups(BLOCK_GROUPS),
      body,
    );
    blocks.push({
      id: blocks.length,
      body,
      collider,
      size: { x: spec.sx, y: spec.sy, z: spec.sz },
      // Half the diagonal of its smallest face: the narrowest way it could go through the Hole.
      footprint: smallestFaceHalfDiagonal(spec.sx, spec.sy, spec.sz),
      volume: spec.sx * spec.sy * spec.sz,
      falling: false,
      swallowed: false,
      colour: spec.colour,
    });
  }
  // Rapier makes each new body awake, and wakes a body when it finds a new contact. A laid-out Level starts at rest,
  // so after one step (which finds every resting contact) each Block sleeps until something disturbs it.
  if (sleep) {
    world.step();
    for (const b of blocks) b.body.sleep();
  }

  const stats = { swallowed: 0, swallowedVolume: 0, steps: 0 };

  function moveHole() {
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
    rimBody.setNextKinematicTranslation({ x: hole.x, y: 0, z: hole.z });
  }

  // Which Blocks are Falling: those that fit through the Hole with their centre over it. A Falling Block that
  // slides back out from over the Hole while still at Ground level stands on the Ground again.
  function sortFalling() {
    const r = hole.r;
    for (const b of blocks) {
      if (b.swallowed) continue;
      const p = b.body.translation();
      const dx = p.x - hole.x, dz = p.z - hole.z;
      const over = dx * dx + dz * dz < r * r;
      if (!b.falling && over && b.footprint < r) {
        b.falling = true;
        b.collider.setCollisionGroups(FALLING_GROUPS);
        b.body.wakeUp();
      } else if (b.falling && !over && p.y > Math.min(b.size.x, b.size.y, b.size.z) / 2 - 0.02) {
        b.falling = false;
        b.collider.setCollisionGroups(BLOCK_GROUPS);
        b.body.wakeUp();
      }
    }
  }

  function swallow() {
    const swallowedNow = [];
    for (const b of blocks) {
      if (b.swallowed || !b.falling) continue;
      if (b.body.translation().y < -RULES.swallowDepth) {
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
      hole.r = Math.min(RULES.holeMaxRadius, Math.sqrt(area / Math.PI));
      if (hole.r > rimRadius * 1.04) buildRim();
    }
    return swallowedNow;
  }

  return {
    blocks,
    hole,
    stats,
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
      stats.steps++;
      return swallow();
    },
    /** How many Blocks are still in play, and how many of those are awake (moving, so costing physics time). */
    counts() {
      let left = 0, awake = 0;
      for (const b of blocks) {
        if (b.swallowed) continue;
        left++;
        if (!b.body.isSleeping()) awake++;
      }
      return { left, awake };
    },
    free() {
      world.free();
    },
  };
}
