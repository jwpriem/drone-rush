import {
  BackSide, BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, PlaneGeometry, ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import { GeoBuilder, KIND } from '../models/GeoBuilder';
import { ATLAS, createBillboardAtlas } from '../style/billboards';
import { PALETTE, col } from '../style/palette';
import { GLSL_COMMON, shared, toonMaterial } from '../style/toon';
import { canyonChunks, riverMaterial } from './canyon';
import { CHUNK, CHUNKS, ROAD_Y, rng } from './layout';

const STREET = 19; // half width between facades

/** Collects billboard quads that all sample one atlas texture. */
class SignBuilder {
  pos: number[] = [];
  uv: number[] = [];
  add(x: number, y: number, z: number, w: number, h: number, yaw: number, cell: number) {
    const m = new Matrix4().makeRotationY(yaw).setPosition(x, y, z);
    const cx = cell % ATLAS.cols;
    const cy = ATLAS.rows - 1 - Math.floor(cell / ATLAS.cols);
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      const p = new Vector3((u - 0.5) * w, (v - 0.5) * h, 0).applyMatrix4(m);
      this.pos.push(p.x, p.y, p.z);
      this.uv.push((cx + u) / ATLAS.cols, (cy + v) / ATLAS.rows);
    }
  }
  build() {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    return g;
  }
}

const WALLS = ['#3A2E4C', '#2F2A48', '#43314A', '#2B2F4C', '#392840'];

function sign(b: GeoBuilder, s: SignBuilder, x: number, y: number, z: number, w: number, h: number, yaw: number, cell: number) {
  const m = new Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  b.with(m, () => {
    b.paint('#1c1628').box(0, 0, -0.35, w + 0.7, h + 0.7, 0.5);
    b.box(0, -h / 2 - 0.7, -0.5, w * 0.7, 0.4, 0.9);
  });
  const n = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  s.add(x + n.x * 0.02, y, z + n.z * 0.02, w, h, yaw, cell);
}

function tower(b: GeoBuilder, r: () => number, x: number, z: number, w: number, d: number, h: number) {
  const seed = r();
  const wall = WALLS[Math.floor(r() * WALLS.length)];
  const base = ROAD_Y;
  const type = Math.floor(r() * 5);
  const body = (cx: number, y0: number, hh: number, ww: number, dd: number, taper = 1) =>
    b.paint(wall, 1, KIND.windows, seed).box(cx, y0 + hh / 2, z, ww, hh, dd, taper);
  const ledge = (y: number, ww: number, dd: number, t = 0.8) => b.paint(wall, 0.62).box(x, y, z, ww + 0.9, t, dd + 0.9);

  let top = base + h;
  if (type === 0) {
    // stepped tower
    body(x, base, h * 0.55, w, d);
    ledge(base + h * 0.55, w, d);
    body(x, base + h * 0.55, h * 0.3, w * 0.78, d * 0.78);
    ledge(base + h * 0.85, w * 0.78, d * 0.78);
    body(x, base + h * 0.85, h * 0.15, w * 0.5, d * 0.5);
  } else if (type === 1) {
    // slab with outer ribs
    body(x, base, h, w, d);
    const ribs = 4;
    b.paint(wall, 0.7);
    for (let i = 0; i <= ribs; i++) {
      const zz = z - d / 2 + (d * i) / ribs;
      b.box(x, base + h / 2, zz, w + 1.1, h, 0.55);
    }
    ledge(top, w, d, 1.4);
  } else if (type === 2) {
    // sloped crown
    body(x, base, h * 0.82, w, d);
    ledge(base + h * 0.82, w, d);
    b.paint(wall, 0.85).box(x, base + h * 0.91, z, w * 0.95, h * 0.18, d * 0.95, 0.35);
  } else if (type === 3) {
    // podium with a slimmer shaft
    body(x, base, h * 0.3, w * 1.12, d * 1.04);
    ledge(base + h * 0.3, w * 1.12, d * 1.04, 1.2);
    body(x, base + h * 0.3, h * 0.7, w * 0.72, d * 0.8);
    b.paint(wall, 0.6).box(x, base + h * 0.7, z, w * 0.76, 2.2, d * 0.84);
  } else {
    // two joined shafts
    body(x - w * 0.22, base, h, w * 0.5, d);
    body(x + w * 0.24, base, h * 0.82, w * 0.52, d * 0.86);
    b.paint(wall, 0.6).box(x - w * 0.22, top + 0.5, z, w * 0.55, 1.4, d * 1.03);
  }
  // roof clutter and masts
  b.paint('#241c33');
  for (let i = 0; i < 3; i++) b.box(x + (r() - 0.5) * w * 0.35, top + 1, z + (r() - 0.5) * d * 0.35, 1 + r() * 2, 2 + r() * 2, 1 + r() * 2);
  if (r() > 0.35) {
    const mast = 6 + r() * 14;
    b.box(x, top + mast / 2, z, 0.5, mast, 0.5, 0.3);
    b.paint('#ff3a5c', 1.6, KIND.emissive).box(x, top + mast, z, 0.35, 0.5, 0.35);
  }
  // edge lighting
  if (r() > 0.55) {
    const c = r() > 0.5 ? PALETTE.cyan : PALETTE.magenta;
    const side = Math.sign(x);
    b.paint(c, 0.75, KIND.emissive).box(x - side * (w / 2 + 0.12), base + h * 0.22, z + d / 2 + 0.05, 0.12, h * 0.4, 0.08);
  }
}

function chunk(index: number) {
  const r = rng(977 * (index + 3));
  const b = new GeoBuilder();
  const s = new SignBuilder();
  let cell = index * 5;
  for (const side of [-1, 1]) {
    // street-level blocks: ledges, pipes, shopfronts and signs close to the player
    let z = 0;
    while (z > -CHUNK + 6) {
      const d = Math.min(15 + r() * 13, CHUNK + z);
      const w = 14 + r() * 6;
      const h = 42 + r() * 58;
      const cx = side * (STREET + w / 2 + r() * 2.5);
      const cz = z - d / 2;
      tower(b, r, cx, cz, w, d - 1.6, h);
      const face = side * STREET;
      b.paint('#241b33').box(face + side * 0.4, ROAD_Y + 4, cz, 2.4, 8, d - 1);
      b.paint('#1a1326').box(face - side * 0.3, ROAD_Y + 8.3, cz, 3.8, 0.7, d - 0.4);
      b.paint(r() > 0.5 ? PALETTE.magenta : PALETTE.cyan, 0.8, KIND.emissive).box(face - side * 2.2, ROAD_Y + 8.3, cz, 0.12, 0.16, d - 2);
      for (let i = 0; i < 3; i++) {
        b.paint(r() > 0.4 ? '#ff9a4a' : '#39c7d6', 0.26, KIND.emissive).box(face - side * 0.85, ROAD_Y + 4, cz + (i - 1) * d * 0.3, 0.12, 2.6, d * 0.2);
        b.paint('#1a1326').box(face - side * 0.95, ROAD_Y + 4, cz + (i - 1) * d * 0.3, 0.2, 2.8, 0.3);
        b.box(face - side * 0.95, ROAD_Y + 4.4, cz + (i - 1) * d * 0.3, 0.2, 0.25, d * 0.2);
      }
      b.paint('#2d2340').box(face + side * 0.8, ROAD_Y + 17, z - 1.4, 1.1, 34, 1.1);
      // facade screen, turned slightly towards the player, and a hanging blade sign
      const y = ROAD_Y + 14 + r() * 16;
      if (r() > 0.2) sign(b, s, face - side * 1.6, y, cz, 9 + r() * 4, 6 + r() * 2.5, -side * (0.55 + r() * 0.35), cell++ % 12);
      if (r() > 0.35) sign(b, s, face - side * 2.6, y + 10 - r() * 16, z - 1, 3.6, 5.4 + r() * 3, 0, cell++ % 12);
      z -= d;
    }
    // second and third rows give the skyline its layers
    for (let i = 0; i < 4; i++) {
      tower(b, r, side * (46 + r() * 16), -CHUNK * ((i + 0.5) / 4), 18 + r() * 8, 20 + r() * 8, 85 + r() * 70);
      tower(b, r, side * (82 + r() * 40), -CHUNK * ((i + 0.3) / 4), 22 + r() * 12, 24, 100 + r() * 90);
    }
  }
  viaduct(b, index);
  const group = new Group();
  group.add(new Mesh(b.build(), toonMaterial()));
  return { group, signs: s.build() };
}

/** Curved elevated track: runs beside the street and sweeps across it once per chunk. */
function viaduct(b: GeoBuilder, index: number) {
  const side = index % 2 ? 1 : -1;
  const steps = 22;
  const y = ROAD_Y + (index % 2 ? 6.5 : 9);
  const at = (t: number): [number, number] => {
    const u = t / steps;
    return [side * (34 - 68 * (u * u * (3 - 2 * u))), -CHUNK * (0.45 + 0.5 * u)];
  };
  const ring = (t: number): [number, number, number][] => {
    const [x, z] = at(t);
    const [x2, z2] = at(t + 0.01);
    const l = Math.hypot(x2 - x, z2 - z);
    const [nx, nz] = [-(z2 - z) / l, (x2 - x) / l];
    const p = (o: number, h: number): [number, number, number] => [x + nx * o, y + h, z + nz * o];
    return [p(-1.6, -1.7), p(1.6, -1.7), p(2.9, -0.4), p(3.1, 0.7), p(-3.1, 0.7), p(-2.9, -0.4)];
  };
  for (let i = 0; i < steps; i++) {
    b.loft([ring(i), ring(i + 1)], false, (_s, k) => b.paint(k === 3 ? '#4a3a5c' : '#33273f'));
    const [x, z] = at(i + 0.5);
    b.paint(i % 2 ? PALETTE.cyan : PALETTE.orange, 0.9, KIND.emissive).box(x, y + 0.85, z, 0.7, 0.1, 0.7);
    if (i % 6 === 3) {
      b.paint('#2b2138').box(x, (y + ROAD_Y) / 2 - 0.8, z, 1.7, y - ROAD_Y - 1.6, 1.7);
      b.box(x, y - 2.2, z, 3.6, 1.2, 2.4, 1.3);
    }
  }
}

function roadMaterial() {
  return new ShaderMaterial({
    uniforms: {
      ...shared,
      uScroll: { value: 0 },
      uCyan: { value: col(PALETTE.cyan) },
      uMagenta: { value: col(PALETTE.magenta) },
      uOrange: { value: col('#ff8a3c') },
    },
    vertexShader: `varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform float uScroll; uniform vec3 uCyan, uMagenta, uOrange;
      varying vec3 vWorld;
      void main() {
        float x = vWorld.x, z = vWorld.z - uScroll;
        vec3 ray = vWorld - cameraPosition; float dist = length(ray); ray /= dist;
        vec3 c = mix(vec3(0.028, 0.018, 0.06), vec3(0.075, 0.045, 0.13), fbm(vec2(x * 0.9, z * 0.05)));
        // wet asphalt drags the neon of the facades towards the viewer
        float n = noise(vec2(x * 2.3, z * 0.028));
        float side = smoothstep(3.0, 17.0, abs(x));
        vec3 spill = mix(uMagenta, uCyan, step(0.5, noise(vec2(floor(x * 0.4), z * 0.02))));
        c += spill * smoothstep(0.62, 0.9, n) * (0.10 + 0.30 * side);
        c += uSun * vec3(1.0, 0.55, 0.42) * pow(max(dot(ray, normalize(vec3(uSunDir.x, -0.16, uSunDir.z))), 0.0), 40.0) * (0.25 + 0.5 * n);
        // lane marks
        float lane = abs(fract(x / 4.6 + 0.5) - 0.5) * 4.6;
        c += vec3(0.42, 0.36, 0.5) * (1.0 - smoothstep(0.05, 0.12, lane)) * step(0.45, fract(z / 9.0)) * step(abs(x), 15.0) * 0.55;
        // traffic: tail lights drive away on the right, headlights approach on the left
        float id = floor(x / 4.6 + 0.5), dir = x > 0.0 ? 1.0 : -1.0;
        float lx = (x / 4.6 + 0.5 - id) - 0.5;
        float zz = z + dir * uTime * (9.0 + 3.0 * hash(vec2(id, 2.0))) + id * 13.0;
        float car = floor(zz / 17.0), fz = fract(zz / 17.0);
        float on = step(0.32, hash(vec2(id, car))) * step(abs(x), 14.0);
        float lamps = smoothstep(0.10, 0.03, abs(abs(lx) - 0.16));
        float tail = smoothstep(0.02, 0.05, fz) * smoothstep(0.5, 0.05, fz);
        float body = step(abs(lx), 0.24) * step(0.02, fz) * step(fz, 0.30);
        c = mix(c, vec3(0.05, 0.035, 0.09), body * on);
        c += (dir > 0.0 ? vec3(1.0, 0.10, 0.14) : vec3(1.0, 0.72, 0.42)) * lamps * tail * on * 1.6;
        gl_FragColor = vec4(applyHaze(c, ray, dist, 0.0068), 1.0);
      }`,
  });
}

function skyMaterial() {
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { ...shared },
    vertexShader: `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform vec3 uSkyLow, uSkyMid, uDisc, uCloudLow, uCloudHigh; uniform float uCloud, uStars; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y + 0.03 * (fbm(d.xz * 3.0) - 0.5);
        vec3 c = mix(uSkyLow, uSkyMid, smoothstep(0.02, 0.24, h));
        c = mix(c, uSkyHigh, smoothstep(0.16, 0.55, h));
        float s = max(dot(d, uSunDir), 0.0);
        c = mix(c, uSun, pow(s, 60.0) * 0.8);
        c = mix(uStreetHaze * 1.15, c, smoothstep(0.35, 0.95, s) * 0.85 + 0.15);
        c += uDisc * smoothstep(0.9988, 0.9992, s) * 0.9;
        vec2 grid = vec2(atan(d.x, -d.z) * 70.0, d.y * 70.0), star = floor(grid);
        float spark = hash(star);
        c += uStars * step(0.965, spark) * smoothstep(0.16, 0.05, length(fract(grid) - 0.5)) * (0.5 + 0.5 * sin(uTime * 2.0 + spark * 900.0)) * smoothstep(0.08, 0.3, d.y);
        // painted cloud bars, lit from below
        vec2 q = vec2(d.x / max(d.y + 0.12, 0.05), 1.0 / max(d.y + 0.12, 0.05));
        float f = fbm(vec2(q.x * 1.1 + uTime * 0.004, q.y * 2.6));
        f += uCloud * 0.16;
        float cloud = smoothstep(0.52, 0.56, f) * 0.5 + smoothstep(0.62, 0.65, f) * 0.5;
        vec3 lit = mix(uCloudLow, uCloudHigh, smoothstep(0.1, 0.4, h));
        c = mix(c, lit, cloud * (0.55 + 0.35 * uCloud) * smoothstep(0.03, 0.12, d.y) * mix(smoothstep(0.7, 0.3, d.y), 1.0, uCloud));
        c += vec3(0.42, 0.5, 0.6) * uLightning * (0.6 + 0.6 * cloud);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

function signMaterial() {
  return new ShaderMaterial({
    uniforms: { ...shared, uMap: { value: createBillboardAtlas() } },
    vertexShader: `varying vec2 vUv; varying vec3 vWorld; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform sampler2D uMap; varying vec2 vUv; varying vec3 vWorld;
      void main() {
        vec2 cell = floor(vUv * vec2(${ATLAS.cols}.0, ${ATLAS.rows}.0));
        float flicker = 0.93 + 0.07 * step(0.25, noise(vec2(uTime * 7.0, cell.x + cell.y * 5.0)));
        float w = fwidth(vUv.y * 200.0);
        float scan = mix(0.80 + 0.20 * step(0.5, fract(vUv.y * 200.0)), 0.9, smoothstep(0.3, 0.8, w));
        vec3 c = texture2D(uMap, vUv).rgb * scan * flicker * 0.95;
        vec3 ray = vWorld - cameraPosition; float dist = length(ray);
        gl_FragColor = vec4(applyHaze(c, ray / dist, dist, 0.0052), 1.0);
      }`,
  });
}

export type Place = 'city' | 'canyon';
interface Scenery {
  group: Group;
  chunks: Group[];
  floor: ShaderMaterial;
}

export class WorldGenerator {
  readonly group = new Group();
  private places: Partial<Record<Place, Scenery>> = {};
  private current: Scenery;
  private distance = 0;

  constructor() {
    const sky = new Mesh(new SphereGeometry(1, 48, 32), skyMaterial());
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    this.group.add(sky);
    this.current = this.prepare('city');
    this.show('city');
  }

  /** Builds a place the first time it is needed. */
  prepare(name: Place): Scenery {
    const ready = this.places[name];
    if (ready) return ready;
    const group = new Group();
    let chunks: Group[];
    let floor: ShaderMaterial;
    if (name === 'canyon') {
      chunks = canyonChunks();
      floor = riverMaterial();
    } else {
      const signs = signMaterial();
      chunks = Array.from({ length: CHUNKS }, (_, i) => {
        const c = chunk(i);
        c.group.add(new Mesh(c.signs, signs));
        return c.group;
      });
      floor = roadMaterial();
    }
    const ground = new Mesh(new PlaneGeometry(400, 1200).rotateX(-Math.PI / 2), floor);
    ground.position.set(0, ROAD_Y, -450);
    group.add(...chunks, ground);
    group.visible = false;
    this.group.add(group);
    return (this.places[name] = { group, chunks, floor });
  }

  show(name: Place) {
    this.current.group.visible = false;
    this.current = this.prepare(name);
    this.current.group.visible = true;
    this.advance(0);
  }

  /** Moves the scenery towards the camera and recycles chunks that have passed. */
  advance(metres: number) {
    const total = CHUNK * CHUNKS;
    this.distance = (this.distance + metres) % total;
    this.current.chunks.forEach((c, i) => {
      const z = (((this.distance - i * CHUNK - CHUNK) % total) + total) % total;
      c.position.z = z - total + CHUNK * 2;
    });
    this.current.floor.uniforms.uScroll.value += metres;
  }
}
