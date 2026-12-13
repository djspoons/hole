// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// A finger (or mouse) on the screen steers the Hole: it heads for the spot on the Ground under the finger.

import * as THREE from 'three';

export function listenForSteering(canvas, camera, groundLevel, onTarget) {
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const ndc = new THREE.Vector2(), hit = new THREE.Vector3();
  let down = false;
  let last = null;

  function aim(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    last = ndc.clone();
  }
  canvas.addEventListener('pointerdown', (e) => {
    down = true;
    canvas.setPointerCapture(e.pointerId);
    aim(e);
  });
  canvas.addEventListener('pointermove', (e) => down && aim(e));
  const up = () => {
    down = false;
    last = null;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  /** Call once a frame: the camera follows the Hole, so the same finger means a new spot on the Ground. */
  return function update() {
    if (!last) return;
    ray.setFromCamera(last, camera);
    // A flat plane at the Ground's height under the Hole: near enough on gentle slopes.
    plane.constant = -groundLevel();
    if (ray.ray.intersectPlane(plane, hit)) onTarget(hit.x, hit.z);
  };
}
