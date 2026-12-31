import { CircleGeometry, ConeGeometry, DoubleSide, Group, Matrix4, Mesh, ShaderMaterial } from 'three';
import { GeoBuilder, KIND } from './GeoBuilder';
import { PALETTE, col } from '../style/palette';
import { GLSL_COMMON, additive, inkHullMaterial, shared, toonMaterial } from '../style/toon';

export interface DroneSkin {
  hull: string;
  hullLight: string;
  accent: string;
  rim: string;
  flame: string;
}

export const SKINS: Record<'start' | 'cyan' | 'pink' | 'gold' | 'rival' | 'mini', DroneSkin> = {
  start: { hull: '#1F2A40', hullLight: '#3B6A80', accent: PALETTE.magenta, rim: PALETTE.orange, flame: PALETTE.orange },
  cyan: { hull: '#0F4A66', hullLight: '#2BB3CC', accent: '#E8FBFF', rim: PALETTE.cyan, flame: PALETTE.cyan },
  pink: { hull: '#6A1450', hullLight: '#E0479A', accent: PALETTE.cyan, rim: PALETTE.magenta, flame: PALETTE.magenta },
  gold: { hull: '#7A4A0C', hullLight: '#F0B030', accent: '#FFE9A0', rim: '#FFB52E', flame: '#FFB52E' },
  mini: { hull: '#5A1A1E', hullLight: '#E0522A', accent: '#FFD23C', rim: '#FF3A2A', flame: '#FF3A2A' },
  rival: { hull: '#2C2036', hullLight: '#54345A', accent: PALETTE.cyan, rim: PALETTE.cyan, flame: PALETTE.cyan },
};

type V3 = [number, number, number];
const ROTORS: V3[] = [
  [-2.4, 0.16, -1.5],
  [2.4, 0.16, -1.5],
  [-2.35, 0.04, 1.6],
  [2.35, 0.04, 1.6],
];
const RADIUS = 0.84;
const BULK = [1.55, 1.25, 1.3] as const; // fuselage size relative to the rotor frame

/** Eight-sided fuselage slice: flat belly, hard shoulder line, narrow spine. */
function slice(z: number, w: number, top: number, shoulder: number, bottom: number): V3[] {
  return [
    [-w * 0.55, bottom, z], [w * 0.55, bottom, z],
    [w, shoulder - 0.1, z], [w * 0.92, shoulder + 0.05, z],
    [w * 0.4, top, z], [-w * 0.4, top, z],
    [-w * 0.92, shoulder + 0.05, z], [-w, shoulder - 0.1, z],
  ];
}

function fuselage(b: GeoBuilder, skin: DroneSkin) {
  // Fuselage, tail (+z) to nose (-z)
  const body = [
    slice(1.75, 0.5, 0.34, 0.1, -0.24),
    slice(1.45, 0.74, 0.5, 0.16, -0.36),
    slice(0.45, 0.8, 0.6, 0.16, -0.42),
    slice(-0.7, 0.62, 0.46, 0.08, -0.36),
    slice(-1.65, 0.4, 0.2, -0.02, -0.28),
    slice(-2.2, 0.16, 0.0, -0.08, -0.2),
  ];
  b.loft(body, true, (_s, side) => {
    if (side === 3 || side === 5) b.paint(skin.hullLight);
    else if (side === 4) b.paint(skin.hull, 0.8);
    else if (side === 0) b.paint(skin.hull, 0.35);
    else b.paint(skin.hull);
  });
  // Tail grille
  b.paint('#0d0a16').box(0, 0.05, 1.77, 0.62, 0.28, 0.06);
  b.paint(skin.rim, 1.6, KIND.emissive).box(0, 0.05, 1.8, 0.46, 0.05, 0.05);

  // Accent panels and light seams along the shoulders
  for (const s of [-1, 1]) {
    b.with(new Matrix4().makeScale(s, 1, 1), () => {
      b.paint(skin.accent, 0.75, KIND.emissive).quad([0.44, 0.545, 1.3], [0.68, 0.33, 1.3], [0.71, 0.35, 0.85], [0.47, 0.6, 0.85]);
      b.paint(skin.accent, 1.5, KIND.emissive);
      b.quad([0.75, 0.24, 0.5], [0.79, 0.17, 0.5], [0.61, 0.09, -0.75], [0.57, 0.16, -0.75]);
      b.quad([0.57, 0.16, -0.75], [0.61, 0.09, -0.75], [0.41, 0.0, -1.62], [0.37, 0.06, -1.62]);
      // front cannon
      b.paint('#23202f').box(0.46, -0.32, -1.25, 0.16, 0.16, 1.3);
      b.paint(PALETTE.cyan, 2.2, KIND.emissive).box(0.46, -0.32, -1.92, 0.1, 0.1, 0.06);
      // dorsal fin
      b.paint(skin.hull, 0.9).loft([
        [[0.34, 0.5, 1.55], [0.42, 0.5, 1.55], [0.5, 0.68, 1.8], [0.46, 0.68, 1.8]],
        [[0.34, 0.5, 1.15], [0.42, 0.5, 1.15], [0.5, 0.68, 1.55], [0.46, 0.68, 1.55]],
      ]);
      // main engine
      b.with(new Matrix4().makeRotationX(Math.PI / 2).setPosition(0.62, -0.2, 1.3), () => {
        const rows: [string, number, number][] = [
          ['#2c2a38', 1, KIND.plain], ['#4b4656', 1, KIND.plain], ['#211d2b', 1, KIND.plain],
          ['#4b4656', 1, KIND.plain], ['#4b4656', 1, KIND.plain], [skin.flame, 1.1, KIND.emissive], ['#ffe2a0', 1.2, KIND.emissive],
        ];
        b.lathe([[0.2, -0.5], [0.31, -0.2], [0.31, 0.25], [0.25, 0.32], [0.33, 0.72], [0.26, 0.72], [0.15, 0.6], [0, 0.45]], 18, (r) =>
          b.paint(...rows[r]),
        );
      });
    });
  }
}

function hullGeometry(skin: DroneSkin) {
  const b = new GeoBuilder();
  b.with(new Matrix4().makeScale(...BULK), () => fuselage(b, skin));

  // Arms: broad at the hull, twisted flat at the rotor
  for (const [x, y, z] of ROTORS) {
    const s = Math.sign(x);
    const front = z < 0;
    const rx = x - s * RADIUS * 0.9;
    const rz = z + (front ? 0.45 : -0.45) * 0.6;
    const root = front ? -0.35 : 0.95;
    const sec = (px: number, py: number, pz: number, d: number, h: number): V3[] => [
      [px, py - h, pz + d * 0.6], [px, py - h, pz - d * 0.6], [px, py, pz - d], [px, py + h, pz - d * 0.5], [px, py + h, pz + d * 0.5], [px, py, pz + d],
    ];
    const parts = [
      sec(s * 0.75, 0.12, root, 0.72, 0.27),
      sec((s * 0.75 + rx) / 2 + s * 0.1, 0.13, (root + rz) / 2, 0.4, 0.17),
      sec(rx + s * 0.12, y + 0.02, rz, 0.22, 0.1),
    ];
    b.loft(parts, true, (_q, i) => {
      const top = i === 3;
      b.paint(top ? skin.hullLight : skin.hull, top ? 0.9 : 0.75);
    });
    b.paint(skin.accent, 1.2, KIND.emissive).box(s * 1.45, 0.3, (root * 0.6 + rz * 0.4), 0.24, 0.03, 0.12);
  }

  // Rotor ducts: thick dark ring with a lit lower lip
  for (const [i, [x, y, z]] of ROTORS.entries()) {
    const lip = i < 2 ? PALETTE.cyan : skin.rim;
    b.with(new Matrix4().makeTranslation(x, y, z), () => {
      const R = RADIUS;
      const rows: [string, number, number][] = [
        [lip, 1.6, KIND.emissive], ['#2b2836', 1, KIND.plain], ['#3c3947', 1, KIND.plain], ['#57525f', 1, KIND.plain],
        ['#3a3644', 1, KIND.plain], ['#1a1722', 1, KIND.plain], ['#1a1722', 1, KIND.plain],
      ];
      b.lathe([[R, -0.19], [R + 0.1, -0.1], [R + 0.11, 0.02], [R + 0.07, 0.15], [R - 0.03, 0.19], [R - 0.1, 0.13], [R - 0.1, -0.13], [R, -0.19]], 32, (r) =>
        b.paint(...rows[r]),
      );
      b.paint('#2b2836').box(0, -0.1, 0, R * 1.9, 0.06, 0.09);
      b.box(0, -0.1, 0, 0.09, 0.06, R * 1.9);
      b.lathe([[0, -0.16], [0.2, -0.12], [0.2, 0.06], [0.12, 0.16], [0, 0.2]], 10, (r) => b.paint(r === 3 ? '#a9a3b5' : '#4b4656'));
    });
  }
  return b.build(true);
}

function canopyGeometry() {
  const b = new GeoBuilder();
  const c = (z: number, w: number, y: number, h: number): V3[] => [
    [w, y, z], [w * 0.82, y + h * 0.62, z], [w * 0.35, y + h, z], [-w * 0.35, y + h, z], [-w * 0.82, y + h * 0.62, z], [-w, y, z],
  ];
  b.loft([c(0.75, 0.24, 0.5, 0.1), c(0.3, 0.42, 0.4, 0.42), c(-0.4, 0.43, 0.32, 0.44), c(-1.1, 0.33, 0.16, 0.3), c(-1.6, 0.16, 0.08, 0.1)], true, (s) =>
    b.paint(s === 1 ? '#0b2436' : '#07121f'),
  );
  return b.build(true);
}

/** Exhaust and trail shape: solid painted core that breaks up into streaks. */
export function flameMaterial(hex: string, power = 1) {
  return new ShaderMaterial({
    ...additive,
    side: DoubleSide,
    uniforms: { ...shared, uColor: { value: col(hex) }, uPower: { value: power } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN, vV;
      void main() {
        vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform vec3 uColor; uniform float uPower;
      varying vec2 vUv; varying vec3 vN, vV;
      void main() {
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float along = vUv.y;                       // 1 at the nozzle, 0 at the tip
        float n = noise(vec2(vUv.x * 16.0, along * 3.0 + uTime * 9.0));
        float a = smoothstep(0.0, 0.75, along + (n - 0.5) * 0.45) * smoothstep(0.05, 0.75, facing);
        float core = smoothstep(0.62, 0.95, along * (0.5 + 0.55 * facing) + (n - 0.5) * 0.12);
        vec3 c = mix(uColor * 0.85, mix(uColor, vec3(1.0, 0.8, 0.4), 0.75) * 1.05, core);
        gl_FragColor = vec4(c * uPower, a * 0.62);
      }`,
  });
}

function rotorMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: { ...shared },
    vertexShader: `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      varying vec2 vP;
      void main() {
        float r = length(vP), a = atan(vP.y, vP.x);
        float blade = pow(0.5 + 0.5 * cos(a * 3.0 + r * 1.4 - uTime * 31.0), 5.0);
        float arcs = smoothstep(0.75, 0.95, noise(vec2(r * 26.0, 1.0))) * 0.35;
        gl_FragColor = vec4(mix(vec3(0.03, 0.025, 0.06), vec3(0.5, 0.55, 0.68), blade * 0.75 + arcs), 0.42 + 0.35 * blade);
      }`,
  });
}

export function flame(material: ShaderMaterial, radius: number, length: number) {
  const g = new ConeGeometry(radius, length, 16, 6, true);
  g.rotateX(Math.PI).translate(0, -length / 2, 0); // wide end at the origin
  const uv = g.attributes.uv;
  const pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 + pos.getY(i) / length);
  g.rotateX(-Math.PI / 2); // tip trails towards +z
  return new Mesh(g, material);
}

export interface Drone {
  group: Group;
  flames: Mesh[];
}

export function createDrone(skin: DroneSkin, opts: { hero?: boolean; ink?: number; jets?: boolean } = {}): Drone {
  const group = new Group();
  const hull = hullGeometry(skin);
  const canopy = canopyGeometry();
  canopy.scale(...BULK);
  const ink = inkHullMaterial(opts.ink ?? 1.3);
  group.add(new Mesh(hull, toonMaterial({ gloss: 0.55, hero: opts.hero })), new Mesh(hull, ink));
  group.add(new Mesh(canopy, toonMaterial({ gloss: 1.5, hero: opts.hero })), new Mesh(canopy, ink));

  const disc = new CircleGeometry(RADIUS - 0.08, 32);
  const rotor = rotorMaterial();
  for (const p of ROTORS) {
    const m = new Mesh(disc, rotor);
    m.rotation.x = -Math.PI / 2;
    m.position.set(p[0], p[1] + 0.03, p[2]);
    group.add(m);
  }

  const flames: Mesh[] = [];
  const main = flameMaterial(skin.flame, 1.25);
  for (const s of [-1, 1]) {
    const f = flame(main, 0.33, 5);
    f.position.set(s * 0.62 * BULK[0], -0.2 * BULK[1], 1.95 * BULK[2]);
    group.add(f);
    flames.push(f);
  }
  if (opts.jets) {
    // cool stabiliser jets below two of the ducts, as on the moodboard
    const cool = flameMaterial(PALETTE.cyan, 0.9);
    for (const i of [0, 2]) {
      const f = flame(cool, 0.13, 3.2);
      f.position.set(ROTORS[i][0] - 0.25, ROTORS[i][1] - 0.12, ROTORS[i][2] + 0.7);
      group.add(f);
      flames.push(f);
    }
  }
  return { group, flames };
}

/** Stub-winged interceptor, the second enemy silhouette. */
export function createJet(): Group {
  const b = new GeoBuilder();
  const skin = { hull: '#5A2B4C', light: '#A03A62' };
  b.loft(
    [slice(1.6, 0.42, 0.3, 0.05, -0.25), slice(0.6, 0.55, 0.42, 0.08, -0.3), slice(-0.9, 0.34, 0.26, 0, -0.24), slice(-2.6, 0.08, -0.04, -0.08, -0.14)],
    true,
    (_s, i) => b.paint(i >= 3 && i <= 5 ? skin.light : skin.hull),
  );
  for (const s of [-1, 1]) {
    b.with(new Matrix4().makeScale(s, 1, 1), () => {
      b.paint(skin.light).loft([
        [[0.4, 0.1, 1.2], [0.4, 0.1, -0.5], [0.4, -0.06, -0.5], [0.4, -0.06, 1.2]],
        [[2.3, -0.12, 1.55], [2.3, -0.12, 0.75], [2.3, -0.2, 0.75], [2.3, -0.2, 1.55]],
      ]);
      b.paint('#2a2431').box(2.3, -0.12, 0.85, 0.14, 0.16, 1.9);
      b.paint(PALETTE.cyan, 2, KIND.emissive).box(1.3, 0.03, 1.36, 0.8, 0.05, 0.05);
      b.paint(skin.hull).loft([
        [[0.3, 0.3, 1.6], [0.38, 0.3, 1.6], [0.72, 1.0, 1.9], [0.68, 1.0, 1.9]],
        [[0.3, 0.35, 0.7], [0.38, 0.35, 0.7], [0.72, 1.0, 1.5], [0.68, 1.0, 1.5]],
      ]);
      b.with(new Matrix4().makeRotationX(Math.PI / 2).setPosition(0.62, -0.12, 1.3), () => {
        b.lathe([[0.2, -0.6], [0.3, -0.3], [0.3, 0.3], [0.24, 0.5], [0, 0.3]], 12, (r) =>
          r === 3 ? b.paint(PALETTE.orange, 2.4, KIND.emissive) : b.paint('#3b3444'),
        );
      });
    });
  }
  b.paint('#123a52').loft([
    [[0.24, 0.32, 0.5], [0.12, 0.5, 0.5], [-0.12, 0.5, 0.5], [-0.24, 0.32, 0.5]],
    [[0.24, 0.24, -0.5], [0.12, 0.5, -0.4], [-0.12, 0.5, -0.4], [-0.24, 0.24, -0.5]],
    [[0.1, 0.06, -1.5], [0.05, 0.1, -1.5], [-0.05, 0.1, -1.5], [-0.1, 0.06, -1.5]],
  ]);
  const group = new Group();
  const g = b.build(true);
  group.add(new Mesh(g, toonMaterial({ gloss: 0.6, hero: true })), new Mesh(g, inkHullMaterial(1.1)));
  const hot = flameMaterial(PALETTE.orange, 1.2);
  for (const s of [-1, 1]) {
    const f = flame(hot, 0.26, 3.6);
    f.position.set(s * 0.62, -0.12, 1.75);
    group.add(f);
  }
  return group;
}

