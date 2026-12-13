// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// Draws a world with three.js (WebGL). Every Block of one shape is an instance of one mesh, so the whole town is a
// draw call per shape however many Blocks there are. The Ground is one mesh in the Ground's shape, and its shader
// leaves out the disc where the Hole is; below hangs an open, dark shaft, whose shader leaves out whatever of it is
// above the Ground. A Block below Ground level is hidden by the Ground, except where the Hole opens on it.

import * as THREE from 'three';
import { RULES } from '../logic/rules.js';
import { GROUNDS } from '../logic/ground.js';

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

  // Shaders share the Ground's height, written in GLSL by ground.js, and the Hole's place and size.
  const holeUniform = { value: new THREE.Vector3() }; // x, z, radius
  const groundGlsl = `float groundHeight(vec2 p) { ${GROUNDS[world.ground].glsl} }`;
  /** Adds a world-position varying to a built-in material and discards fragments where `cut` says. */
  function cutAway(material, cut) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.hole = holeUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vWorld;\nuniform vec3 hole;\n${groundGlsl}`)
        .replace('void main() {', `void main() {\n  if (${cut}) discard;`);
    };
    return material;
  }

  // The Ground: a grid shaped like the Ground, out beyond the Arena into the fog.
  const extent = RULES.arenaHalf + 40;
  const groundGeometry = new THREE.PlaneGeometry(extent * 2, extent * 2, 160, 160);
  groundGeometry.rotateX(-Math.PI / 2);
  const gp = groundGeometry.attributes.position;
  for (let i = 0; i < gp.count; i++) gp.setY(i, world.height(gp.getX(i), gp.getZ(i)));
  groundGeometry.computeVertexNormals();
  const ground = new THREE.Mesh(
    groundGeometry,
    cutAway(new THREE.MeshLambertMaterial({ color: 0x9ccc65 }), 'distance(vWorld.xz, hole.xy) < hole.z'),
  );
  // Grid lines every 2 m, drawn in the Ground's shader so they bend with it and show its shape.
  const groundCompile = ground.material.onBeforeCompile;
  ground.material.onBeforeCompile = (shader, r) => {
    groundCompile(shader, r);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec2 cell = vWorld.xz / 2.0;
      vec2 line = abs(fract(cell - 0.5) - 0.5) / fwidth(cell);
      float grid = 1.0 - clamp(min(line.x, line.y) - 0.5, 0.0, 1.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.6, grid);`,
    );
  };
  ground.receiveShadow = shadows;
  scene.add(ground);

  // The shaft below the Hole: open cylinder seen from inside, and a floor. The cylinder reaches up above the Ground's
  // highest point round the Hole, and the part above the Ground is cut away.
  const above = 3;
  const shaft = new THREE.Group();
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, RULES.holeDepth + above, 48, 1, true),
    cutAway(new THREE.MeshBasicMaterial({ color: 0x1b1b24, side: THREE.BackSide }), 'vWorld.y > groundHeight(vWorld.xz)'),
  );
  wall.position.y = (above - RULES.holeDepth) / 2;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: 0x050508 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -RULES.holeDepth + 0.01;
  shaft.add(wall, floor);
  scene.add(shaft);

  // The Blocks: one instanced mesh per shape. Each Block's place in its shape's mesh is its slot.
  const geometries = {
    box: new THREE.BoxGeometry(1, 1, 1),
    ball: new THREE.SphereGeometry(0.5, 16, 12),
    cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 20),
  };
  const meshes = {};
  const slot = new Int32Array(world.blocks.length);
  const colour = new THREE.Color();
  for (const shape of Object.keys(geometries)) {
    const mine = world.blocks.filter((b) => b.shape === shape);
    if (!mine.length) continue;
    const mesh = new THREE.InstancedMesh(geometries[shape], new THREE.MeshLambertMaterial(), mine.length);
    mesh.castShadow = mesh.receiveShadow = shadows;
    mesh.frustumCulled = false;
    mine.forEach((b, i) => {
      slot[b.id] = i;
      mesh.setColorAt(i, colour.setHex(b.colour));
    });
    meshes[shape] = mesh;
    scene.add(mesh);
  }

  const m = new THREE.Matrix4(), pos = new THREE.Vector3(), rot = new THREE.Quaternion(), scl = new THREE.Vector3();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const drawnAsleep = new Uint8Array(world.blocks.length); // 1 once a sleeping Block's matrix is up to date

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
      holeUniform.value.set(hole.x, hole.z, hole.r);
      shaft.position.set(hole.x, hole.y, hole.z);
      shaft.scale.set(hole.r, 1, hole.r);

      const changed = new Set();
      for (const b of world.blocks) {
        if (b.swallowed) {
          if (drawnAsleep[b.id] !== 2) {
            meshes[b.shape].setMatrixAt(slot[b.id], zero);
            drawnAsleep[b.id] = 2;
            changed.add(b.shape);
          }
          continue;
        }
        // A sleeping Block hasn't moved since it was last drawn: skip it.
        const asleep = b.body.isSleeping();
        if (asleep && drawnAsleep[b.id]) continue;
        drawnAsleep[b.id] = asleep ? 1 : 0;
        const t = b.body.translation(), q = b.body.rotation();
        m.compose(pos.set(t.x, t.y, t.z), rot.set(q.x, q.y, q.z, q.w), scl.set(b.size.x, b.size.y, b.size.z));
        meshes[b.shape].setMatrixAt(slot[b.id], m);
        changed.add(b.shape);
      }
      for (const shape of changed) meshes[shape].instanceMatrix.needsUpdate = true;

      const back = 11 + hole.r * 2.2;
      camera.position.set(hole.x, hole.y + back * 1.1, hole.z + back);
      camera.lookAt(hole.x, hole.y, hole.z + 1);
      sun.position.set(hole.x - 12, 25, hole.z + 8);
      sun.target.position.set(hole.x, 0, hole.z);
      renderer.render(scene, camera);
    },
    info: () => renderer.info.render,
  };
}
