// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// Watches for garbage collections from inside the page, where no browser says when one ran (Safari has no API for
// it). Each frame leaves one small object behind, a sentinel, registered with a FinalizationRegistry. Nothing holds
// on to it, so the next collection of any kind takes it, together with every later sentinel still waiting; the
// registry then reports each one, later, in a task of its own. The newest sentinel a collection took says the
// collection ran after that frame's sentinel was made, and before the next frame's was: during that frame's work, or
// in the gap after it. How late the report comes doesn't matter.
//
// Used by the page's frame line (main.js) to say how many slow frames had a collection in them.

export function createGcWatch() {
  if (typeof FinalizationRegistry === 'undefined') return null;
  /** Frames after whose sentinel a collection ran. */
  const gcAfter = new Set();
  let collections = 0;
  let batch = -1;
  const registry = new FinalizationRegistry((frame) => {
    // One collection's reports arrive together: keep the newest frame among them.
    if (batch < 0) {
      setTimeout(() => {
        gcAfter.add(batch);
        collections++;
        batch = -1;
      });
    }
    batch = Math.max(batch, frame);
  });
  return {
    /** Call at the start of each frame, with its number. */
    tick(frame) {
      registry.register({ frame }, frame);
      if (gcAfter.size > 2000) for (const f of gcAfter) if (f < frame - 1000) gcAfter.delete(f);
    },
    /** Whether a collection ran during frame `frame`'s work or in the gap after it. */
    ranAfter: (frame) => gcAfter.has(frame),
    get collections() {
      return collections;
    },
  };
}
