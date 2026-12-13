// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// Draws a world with three.js (WebGL). Every Block of one shape is an instance of one mesh, so the whole town is a
// draw call per shape however many Blocks there are. The Ground is one mesh in the Ground's shape, and its shader
// leaves out the disc where the Hole is; below hangs an open, dark shaft, whose shader leaves out whatever of it is
// above the Ground. A Block below Ground level is hidden by the Ground, except where the Hole opens on it.

import * as THREE from 'three';
import { RULES } from '../logic/rules.js';
import { groundHeightGlsl, cubeColumns } from '../logic/ground.js';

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
  const groundGlsl = groundHeightGlsl(world.ground, world.cubes || 0);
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

  // The Ground, out beyond the Arena into the fog: a smooth grid shaped like the Ground, or the faces of the Ground
  // Cubes that show.
  const extent = RULES.arenaHalf + 40;
  const groundGeometry = world.cubes
    ? cubeGroundGeometry(world.height, extent, world.cubes)
    : smoothGroundGeometry(world.height, extent);
  const ground = new THREE.Mesh(
    groundGeometry,
    cutAway(
      new THREE.MeshLambertMaterial(world.cubes ? { vertexColors: true } : { color: 0x9ccc65 }),
      'distance(vWorld.xz, hole.xy) < hole.z',
    ),
  );
  // Lines drawn in the Ground's shader: on smooth Ground a grid every 2 m that bends with it, to show its shape; on
  // Ground Cubes, every cube's edges.
  const groundCompile = ground.material.onBeforeCompile;
  ground.material.onBeforeCompile = (shader, r) => {
    groundCompile(shader, r);
    if (world.cubes) {
      // Each vertex carries its column's cube size, for the lines.
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float cube;\nvarying float vCube;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvCube = cube;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCube;');
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      world.cubes
        ? `#include <color_fragment>
      vec3 cell = vWorld / vCube;
      // Along the axis the face looks down, the coordinate doesn't change across the face: no line from that one.
      vec3 fw = fwidth(cell);
      vec3 line = abs(fract(cell - 0.5) - 0.5) / max(fw, vec3(1e-4)) + step(fw, vec3(1e-5)) * 1e6;
      float grid = 1.0 - clamp(min(min(line.x, line.y), line.z) - 0.5, 0.0, 1.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.7, grid);`
        : `#include <color_fragment>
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
  // The camera follows the Hole across at once, but up and down it eases, about two thirds of the way in
  // cameraEase seconds, so climbing a hill or dropping off a ledge doesn't jolt the view.
  let cameraY = world.hole.y;
  let lastDraw = null;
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

      const now = performance.now();
      const dt = lastDraw === null ? 0 : Math.min(0.1, (now - lastDraw) / 1000);
      lastDraw = now;
      cameraY += (hole.y - cameraY) * (1 - Math.exp(-dt / RULES.cameraEase));
      const back = 11 + hole.r * 2.2;
      camera.position.set(hole.x, cameraY + back * 1.1, hole.z + back);
      camera.lookAt(hole.x, cameraY, hole.z + 1);
      sun.position.set(hole.x - 12, 25, hole.z + 8);
      sun.target.position.set(hole.x, 0, hole.z);
      renderer.render(scene, camera);
    },
    info: () => renderer.info.render,
  };
}

function smoothGroundGeometry(height, extent) {
  const g = new THREE.PlaneGeometry(extent * 2, extent * 2, 160, 160);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  return g;
}

// The Ground Cubes as one mesh of the faces that show: each column's top, grass green, and its sides down to the lowest
// Ground just across them, earth brown. Each column's colours vary a little, so neighbours tell apart.
function cubeGroundGeometry(height, extent, cubes) {
  const pos = [], nrm = [], col = [], size = [], idx = [];
  const grass = new THREE.Color(0x8cc152), earth = new THREE.Color(0x9a7650), c = new THREE.Color();
  const quad = (corners, normal, colour, cube) => {
    const k = pos.length / 3;
    for (const v of corners) {
      pos.push(...v);
      nrm.push(...normal);
      col.push(colour.r, colour.g, colour.b);
      size.push(cube);
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  for (const { x0, z0, size: s, top: y, sides } of cubeColumns(height, cubes, extent)) {
    const x1 = x0 + s, z1 = z0 + s;
    const h = Math.imul(Math.round(x0 * 2) | 0, 73856093) ^ Math.imul(Math.round(z0 * 2) | 0, 19349663);
    const shade = 0.94 + (0.12 * (h >>> 0)) / 4294967296;
    quad([[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]], [0, 1, 0], c.copy(grass).multiplyScalar(shade), s);
    const side = c.copy(earth).multiplyScalar(shade);
    // Each side, wound to face outwards, down to the lowest Ground across it.
    for (const { nx, nz, low: b } of sides) {
      if (b >= y) continue;
      if (nx < 0) quad([[x0, b, z0], [x0, b, z1], [x0, y, z1], [x0, y, z0]], [-1, 0, 0], side, s);
      else if (nx > 0) quad([[x1, b, z1], [x1, b, z0], [x1, y, z0], [x1, y, z1]], [1, 0, 0], side, s);
      else if (nz < 0) quad([[x1, b, z0], [x0, b, z0], [x0, y, z0], [x1, y, z0]], [0, 0, -1], side, s);
      else quad([[x0, b, z1], [x1, b, z1], [x1, y, z1], [x0, y, z1]], [0, 0, 1], side, s);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('cube', new THREE.Float32BufferAttribute(size, 1));
  g.setIndex(idx);
  return g;
}
