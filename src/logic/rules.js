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

  /** The Arena is a square this far from the centre to each edge. */
  arenaHalf: 40,

  holeStartRadius: 0.9,
  holeMaxRadius: 6,
  /** Square metres of Hole gained per cubic metre Swallowed. */
  growthPerVolume: 0.6,
  /** Top speed of the Hole, metres per second. */
  holeSpeed: 7,
  /** How deep the shaft below the Hole goes, and how deep a Block sinks before it is Swallowed. */
  holeDepth: 6,
  swallowDepth: 2.5,
  rimSegments: 24,
  rimThickness: 0.5,
});
