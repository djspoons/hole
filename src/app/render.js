// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// Draws a world with three.js (WebGL). Every Block is one instance of one box mesh, so the whole town is one draw
// call however many Blocks there are. The Ground is a flat ring whose inner edge is the Hole, moving with it; below
// it hangs an open, dark shaft. A Block below Ground level is hidden by the Ground, except where the Hole opens on it.

import * as THREE from 'three';
import { RULES } from '../logic/rules.js';

export function createRenderer(canvas, world, { dpr = Math.min(devicePixelRatio, 2), shadows = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: dpr < 2, powerPreference: 'high-performance' });
  renderer.setPixelRatio(dpr);
  renderer.shadowMap.enabled = shadows;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xbfe3f2);
  scene.fog = new THREE.Fog(0xbfe3f2, 40, 90);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 200);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9a7a, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-12, 25, 8);
  if (shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 1, far: 80 });
  }
  scene.add(sun, sun.target);

  // The Ground: a ring from radius 1 out to far beyond the Arena, scaled by the Hole's radius.
  const ground = new THREE.Mesh(
    new THREE.RingGeometry(1, 400, 64, 1),
    new THREE.MeshLambertMaterial({ color: 0x9ccc65 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = shadows;
  scene.add(ground);

  // The shaft below the Hole: open cylinder seen from inside, and a floor.
  const shaft = new THREE.Group();
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, RULES.holeDepth, 48, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x1b1b24, side: THREE.BackSide }),
  );
  wall.position.y = -RULES.holeDepth / 2;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: 0x050508 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -RULES.holeDepth + 0.01;
  shaft.add(wall, floor);
  scene.add(shaft);

  // The Blocks: one instanced box.
  const n = world.blocks.length;
  const boxes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), n);
  boxes.castShadow = boxes.receiveShadow = shadows;
  boxes.frustumCulled = false;
  const colour = new THREE.Color();
  for (const b of world.blocks) boxes.setColorAt(b.id, colour.setHex(b.colour));
  scene.add(boxes);

  const m = new THREE.Matrix4(), pos = new THREE.Vector3(), rot = new THREE.Quaternion(), scl = new THREE.Vector3();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const drawnAsleep = new Uint8Array(n); // 1 once a sleeping Block's matrix is up to date

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  return {
    camera,
    resize,
    draw() {
      const { hole } = world;
      ground.position.set(hole.x, 0, hole.z);
      ground.scale.set(hole.r, hole.r, 1);
      shaft.position.set(hole.x, 0, hole.z);
      shaft.scale.set(hole.r, 1, hole.r);

      let changed = false;
      for (const b of world.blocks) {
        if (b.swallowed) {
          if (drawnAsleep[b.id] !== 2) {
            boxes.setMatrixAt(b.id, zero);
            drawnAsleep[b.id] = 2;
            changed = true;
          }
          continue;
        }
        // A sleeping Block hasn't moved since it was last drawn: skip it.
        const asleep = b.body.isSleeping();
        if (asleep && drawnAsleep[b.id]) continue;
        drawnAsleep[b.id] = asleep ? 1 : 0;
        const t = b.body.translation(), q = b.body.rotation();
        m.compose(pos.set(t.x, t.y, t.z), rot.set(q.x, q.y, q.z, q.w), scl.set(b.size.x, b.size.y, b.size.z));
        boxes.setMatrixAt(b.id, m);
        changed = true;
      }
      if (changed) boxes.instanceMatrix.needsUpdate = true;

      const back = 11 + hole.r * 2.2;
      camera.position.set(hole.x, back * 1.1, hole.z + back);
      camera.lookAt(hole.x, 0, hole.z + 1);
      sun.position.set(hole.x - 12, 25, hole.z + 8);
      sun.target.position.set(hole.x, 0, hole.z);
      renderer.render(scene, camera);
    },
    info: () => renderer.info.render,
  };
}
