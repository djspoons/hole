// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// Every tuned number, in metres, seconds and kilograms.
export const RULES = Object.freeze({
  /** One physics step, in seconds. The page runs as many steps as real time needs, whatever the frame rate. */
  step: 1 / 60,
  /** The most steps one frame may run, so a long stall doesn't snowball. */
  maxStepsPerFrame: 4,
  gravity: 9.81 * 1.5,
  friction: 0.6,

  /** Spin damping for balls and cylinders, so a rolling one slows and stops (Rapier has no rolling resistance). */
  rollDamping: 1.5,
  /** Grid size of a curved Ground's triangle mesh, metres. */
  groundCell: 1,
  /** The size of a Ground Cube, when the Ground is made of them. */
  groundCube: 1,
  /** A Block that drops below this height without being over the Hole has left the world. */
  lostBelow: -30,

  /** How slowly the camera follows the Hole up and down, seconds (render.js). */
  cameraEase: 0.6,
  /** Before the first frame, the page runs the physics until no more than this share of the Blocks (and at least 20)
   * are still moving, for at most settleSeconds of game time, so a Level starts at rest: Blocks laid out over ledges
   * have already tipped, and balls have rolled into the hollows. */
  settledShare: 0.01,
  settleSeconds: 4,

  /** The Arena is a square this far from the centre to each edge. */
  arenaHalf: 40,

  holeStartRadius: 0.9,
  holeMaxRadius: 6,
  /** Square metres of Hole gained per cubic metre Swallowed. */
  growthPerVolume: 0.6,
  /** How quickly the Hole grows to its new size after Swallowing: about two thirds of the way in this many seconds. */
  growEase: 0.35,
  /** Top speed of the Hole, metres per second. */
  holeSpeed: 7,
  /** How deep the shaft below the Hole goes, and how deep a Block sinks before it is Swallowed. */
  holeDepth: 6,
  swallowDepth: 2.5,
  rimSegments: 24,
  /** How fast the Rim may rise or sink to follow the Ground, metres per second. */
  rimClimb: 4,
  /** How far the Rim's walls reach below the shaft's floor (see world.js). */
  wallReach: 4,
  rimThickness: 0.5,
});
