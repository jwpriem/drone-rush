import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Matrix4, Mesh, ShaderMaterial } from 'three';
import { GeoBuilder, KIND } from '../models/GeoBuilder';
import { GLSL_COMMON, shared, toonMaterial } from '../style/toon';
import { CHUNK, CHUNKS, ROAD_Y, rng } from './layout';

type V3 = [number, number, number];
const STEPS = 20; // wall columns per chunk
const TOTAL = STEPS * CHUNKS;
const BANK = 19.5; // half width of the river
/** Cross-section of a wall as [height, distance from the river]: cliffs with ledges in between. */
const PROFILE = [[-2, 0], [7, 1.2], [8.5, 5.5], [21, 6.3], [33, 7.6], [34.5, 11.5], [49, 12.3], [64, 13.5], [66, 18], [84, 20], [86, 62]];
const LEDGE = 1;

const hash = (a: number, b: number, c: number) => rng(a * 7919 + b * 104729 + c * 1299709)();

/** One point of the wall. It repeats after the last chunk, so the canyon has no seams. */
function wallPoint(side: number, column: number, level: number): V3 {
  const i = ((column % TOTAL) + TOTAL) % TOTAL;
  const a = (i / TOTAL) * Math.PI * 2;
  const bend = Math.sin(a * 5 + side) + Math.sin(a * 11 + side * 2) * 0.7;
  const rib = hash(Math.floor(i / 2), side + 2, 1) * 3.4; // pillars of rock standing forward
  const j = (k: number) => hash(i, level + 20 * (side + 2), k) - 0.5;
  const [h, off] = PROFILE[level];
  const tall = level > 5 ? 0.82 + 0.3 * hash(Math.floor(i / 3), side + 2, 4) : 1;
  return [side * (BANK + off + bend * 1.4 + rib + j(1) * 1.6), ROAD_Y + (h + (level ? j(2) * 2 : 0)) * tall, -column * (CHUNK / STEPS) + j(3) * 2.4];
}

/** Uneven column of rock from ring radii at given heights. */
function pillar(b: GeoBuilder, r: () => number, x: number, y: number, z: number, rings: [number, number][], sides = 7) {
  b.loft(rings.map(([h, radius]) => Array.from({ length: sides }, (_, i): V3 => {
    const a = (i / sides) * Math.PI * 2;
    const q = radius * (0.82 + r() * 0.36);
    return [x + Math.cos(a) * q, y + h, z + Math.sin(a) * q];
  })));
}

function crystals(b: GeoBuilder, r: () => number, at: V3, side: number, size: number) {
  for (let i = 0; i < 4; i++) {
    const h = size * (0.5 + r() * 0.9);
    const w = h * 0.17;
    const lean = new Matrix4().makeRotationZ(side * (0.1 + r() * 0.5)).multiply(new Matrix4().makeRotationX((r() - 0.5) * 1.1));
    b.with(lean.setPosition(at[0], at[1] - 0.4, at[2] + (i - 1.5) * size * 0.3), () => {
      const ring = (y: number, q: number) => Array.from({ length: 5 }, (_, k): V3 => [Math.cos(k * 1.257) * q, y, Math.sin(k * 1.257) * q]);
      b.paint('#ffffff', 0.8 + r() * 0.4, KIND.glow).loft([ring(0, w), ring(h * 0.72, w * 1.15), ring(h, 0.02)]);
    });
  }
}

function tree(b: GeoBuilder, r: () => number, [x, y, z]: V3) {
  const s = 0.8 + r() * 0.7;
  b.paint('#4a3026').box(x, y + s, z, 0.5 * s, 2.4 * s, 0.5 * s);
  for (let i = 0; i < 3; i++) {
    b.with(new Matrix4().makeTranslation(x, y + (1.5 + i * 1.5) * s, z), () => b.paint('#ffffff', 0.8 + i * 0.16, KIND.plant).lathe([[(2 - i * 0.45) * s, 0], [0, 2.5 * s]], 6));
  }
}

/** A stone arch over the river, high enough to fly under. */
function arch(b: GeoBuilder, r: () => number, z: number) {
  const steps = 12;
  const width = 3.5 + r() * 2.5;
  b.paint('#ffffff', 0.95, KIND.rock).loft(Array.from({ length: steps + 1 }, (_, i) => {
    const a = (i / steps) * Math.PI;
    const [x, y] = [-Math.cos(a) * 30, 2 + Math.sin(a) * 20.5];
    const thick = 2.6 + Math.abs(Math.cos(a)) * 3 + r() * 0.8;
    const [nx, ny] = [-Math.cos(a), Math.sin(a)];
    const p = (o: number, w: number): V3 => [x + nx * o, y + ny * o, z + w * width + (r() - 0.5)];
    return [p(-thick * 0.7, 0.6), p(-thick * 0.7, -0.6), p(0, -1), p(thick, -0.7), p(thick, 0.7), p(0, 1)];
  }));
}

function ropeBridge(b: GeoBuilder, z: number) {
  const planks = 34;
  const at = (i: number): [number, number] => {
    const u = (i / planks) * 2 - 1;
    return [u * 26, 16 + u * u * 4];
  };
  for (let i = 0; i < planks; i++) {
    const [x, y] = at(i);
    const [x2, y2] = at(i + 1);
    b.with(new Matrix4().makeRotationZ(Math.atan2(y2 - y, x2 - x)).setPosition((x + x2) / 2, (y + y2) / 2, z), () => {
      b.paint(i % 3 ? '#8a5a34' : '#6d4427').box(0, 0, 0, 1.25, 0.25, 3);
      for (const s of [-1, 1]) {
        b.paint('#d8b27a').box(0, 1.7, s * 1.45, 1.65, 0.14, 0.14);
        if (i % 3 === 0) b.box(0, 0.85, s * 1.45, 0.14, 1.7, 0.14);
      }
    });
  }
}

export function canyonChunk(index: number) {
  const r = rng(4211 * (index + 5));
  const b = new GeoBuilder();
  const falls: number[] = [];
  const fallUv: number[] = [];
  const first = index * STEPS;
  const local = (p: V3): V3 => [p[0], p[1], p[2] + index * CHUNK];
  const mid = (side: number, column: number): V3 => {
    const [p, q] = [local(wallPoint(side, column, LEDGE)), local(wallPoint(side, column, LEDGE + 1))];
    return [p[0] * 0.4 + q[0] * 0.6, p[1] * 0.4 + q[1] * 0.6, p[2] * 0.4 + q[2] * 0.6];
  };
  for (const side of [-1, 1]) {
    for (let i = 0; i < STEPS; i++) {
      for (let l = 0; l < PROFILE.length - 1; l++) {
        const [p, q, s, t] = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([di, dl]) => local(wallPoint(side, first + i + di, l + dl)));
        b.paint('#ffffff', 0.86 + hash(first + i, l, side + 9) * 0.28, KIND.rock);
        if (side < 0) b.quad(p, t, s, q);
        else b.quad(p, q, s, t);
      }
      const roll = r();
      if (roll < 0.3) crystals(b, r, mid(side, first + i), side, 3 + r() * 2.5);
      else if (roll < 0.72) tree(b, r, mid(side, first + i));
      if (r() < 0.5) {
        const [x, y, z] = local(wallPoint(side, first + i, 5));
        tree(b, r, [x + side * 2, y, z]);
      }
    }
    // balanced rocks along the water
    for (let i = 0; i < 2; i++) {
      const z = -CHUNK * (0.1 + i * 0.5 + r() * 0.3);
      const h = 9 + r() * 12;
      b.paint('#ffffff', 1.05, KIND.rock);
      pillar(b, r, side * (17 + r() * 1.5), ROAD_Y - 1, z, [[0, 2.6], [h * 0.4, 1.7], [h * 0.75, 1.3], [h, 1.5]]);
      pillar(b, r, side * 17.8, ROAD_Y + h - 1.2, z, [[0, 1.4], [1.2, 3], [2.8, 2.7], [3.6, 1.5]]);
      crystals(b, r, [side * 15.5, ROAD_Y, z - 14 - r() * 12], side, 4);
    }
    // table mountains behind the edge
    for (let i = 0; i < 3; i++) {
      const w = 16 + r() * 16;
      const h = 95 + r() * 60;
      b.paint('#ffffff', 0.95, KIND.rock);
      pillar(b, r, side * (88 + r() * 60), ROAD_Y, -CHUNK * ((i + r() * 0.6) / 3), [[0, w * 1.5], [h * 0.55, w * 1.25], [h * 0.62, w], [h * 0.97, w * 0.92], [h, w * 0.8]], 9);
    }
  }
  // a waterfall down one of the walls
  const side = index % 2 ? 1 : -1;
  const z = -CHUNK * (0.3 + r() * 0.4);
  const w = 7 + r() * 3;
  // it hangs just in front of whatever sticks out furthest behind it
  const near = Math.round((-z / CHUNK) * STEPS);
  const front = (level: number) => Math.min(...[-1, 0, 1].map((d) => Math.abs(wallPoint(side, first + near + d, level)[0])));
  const drop: [number, number][] = [
    [front(8), 67], [front(7) - 0.5, 65], [front(6) - 0.5, 49], [front(5) - 0.5, 35.5], [front(4) - 0.5, 34], [front(3) - 0.5, 21], [front(2) - 0.5, 9.5], [front(1) - 0.6, 7.5], [front(0) - 0.8, -1],
  ];
  for (let i = 0; i < drop.length - 1; i++) {
    const [[x1, y1], [x2, y2]] = [drop[i], drop[i + 1]];
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      falls.push(side * (v ? x2 : x1), ROAD_Y + (v ? y2 : y1), z + (u - 0.5) * w * (1 + (v ? i + 1 : i) * 0.05));
      fallUv.push(u, v ? y2 : y1);
    }
  }
  if (index % 2 === 0) arch(b, r, -CHUNK * 0.75);
  else if (index === 1) ropeBridge(b, -CHUNK * 0.8);
  else arch(b, r, -CHUNK * 0.15);
  const water = new BufferGeometry();
  water.setAttribute('position', new Float32BufferAttribute(falls, 3));
  water.setAttribute('uv', new Float32BufferAttribute(fallUv, 2));
  return { rock: b.build(), water };
}

/** Lava and water share one look: flat bands of colour that flow. */
const FLOW = /* glsl */ `
  uniform vec3 uWater, uFoam; uniform float uLava;
  vec3 flow(vec2 p, float t) {
    float a = fbm(p + vec2(0.0, t)), b = fbm(p * 1.7 + vec2(5.0, t * 1.6));
    float ridge = abs(a - b), fine = 1.0 - smoothstep(0.12, 0.5, fwidth(p.y) * 1.7); // far away the lines would only flicker
    vec3 water = mix(uWater * 0.6, uWater, smoothstep(0.36, 0.4, a));
    water = mix(water, uFoam, mix(0.16, (1.0 - smoothstep(0.018, 0.03, ridge)) * 0.75, fine));
    vec3 lava = mix(uWater * 0.12, uWater * 1.1, smoothstep(0.48, 0.53, a));
    lava = mix(lava, uFoam * 1.25, smoothstep(0.62, 0.65, a));
    return mix(water, lava, uLava);
  }`;

export function riverMaterial() {
  return new ShaderMaterial({
    uniforms: { ...shared, uScroll: { value: 0 } },
    vertexShader: `varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON} ${FLOW}
      uniform float uScroll; uniform vec3 uRockLow, uRockHigh; varying vec3 vWorld;
      void main() {
        vec3 ray = vWorld - cameraPosition; float dist = length(ray); ray /= dist;
        vec2 p = vec2(vWorld.x * 0.2, (vWorld.z - uScroll) * 0.045);
        vec3 c = flow(p, -uTime * 0.25);
        float bank = abs(vWorld.x) + 3.0 * noise(p * vec2(1.0, 4.0));
        vec3 sand = mix(uRockLow, uRockHigh, 0.35 + 0.3 * step(0.5, noise(p * vec2(3.0, 9.0)))) * 0.62;
        c = mix(c, uFoam, smoothstep(15.6, 15.9, bank) * 0.8);
        c = mix(c, sand, smoothstep(16.5, 16.8, bank));
        c += uSun * pow(max(dot(ray, normalize(vec3(uSunDir.x, -0.16, uSunDir.z))), 0.0), 40.0) * (0.2 + 0.6 * step(0.55, noise(p * vec2(8.0, 14.0)))) * (1.0 - uLava);
        gl_FragColor = vec4(applyHaze(c, ray, dist, 0.0068), 1.0);
      }`,
  });
}

export function fallsMaterial() {
  return new ShaderMaterial({
    side: DoubleSide,
    uniforms: { ...shared },
    vertexShader: `varying vec2 vUv; varying vec3 vWorld; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON} ${FLOW}
      varying vec2 vUv; varying vec3 vWorld;
      void main() {
        float edge = abs(vUv.x - 0.5) + 0.12 * noise(vec2(vUv.x * 3.0, vUv.y * 0.3 + uTime * 5.0));
        if (edge > 0.5) discard;
        vec3 c = flow(vec2(vUv.x * 5.0, vUv.y * 0.07), uTime * mix(1.6, 0.4, uLava));
        c = mix(c, uFoam, max(smoothstep(0.38, 0.42, edge), smoothstep(6.0, 1.0, vUv.y)) * 0.8);
        vec3 ray = vWorld - cameraPosition; float dist = length(ray);
        gl_FragColor = vec4(applyHaze(c, ray / dist, dist, 0.0068), 1.0);
      }`,
  });
}

export function canyonChunks() {
  const stone = toonMaterial();
  const falls = fallsMaterial();
  return Array.from({ length: CHUNKS }, (_, i) => {
    const { rock, water } = canyonChunk(i);
    const g = new Group();
    g.add(new Mesh(rock, stone), new Mesh(water, falls));
    return g;
  });
}
