# First iPad check

Written 2026-12-14. The owner played the prototype (as of [steep hills](block-physics-steep-2026-12-13.md), with the
later garbage and Hole-growth fixes) on an iPad, in Safari.

**Setup:** 8,000 Blocks, smooth steep hills, mixed shapes (boxes, balls, cylinders), Autopilot.

**Seen:**

- 55 to 60 fps most of the time; "fps now" (the average of the last 30 frames) read 60 throughout.
- The lowest frame in a 5 s window got down to 45 fps (one frame of about 22 ms) at the busiest, with about 300
  Blocks awake.
- Physics about 4 ms a frame even then.

**Reading it.** That answers the prototype's question: a few thousand Blocks can be simulated and drawn on an iPad at
60 fps, at the largest town and on one of the costliest Grounds tried. The odd slow frame isn't physics on average (4 ms
of 16.7); a single frame running two physics steps, a garbage collection, or a burst of Blocks waking at once are the
likely causes, to look into if it shows in play.

Earlier stutters the owner reported, every half second and when the Hole grew after a big Swallow, were fixed before
this check (garbage from reading every Block's position each step; the Hole's radius jumping and its Rim being
rebuilt).
