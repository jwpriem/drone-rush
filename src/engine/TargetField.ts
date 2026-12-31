import { DoubleSide, Group, MathUtils, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { StuntHoop } from './Effects';
import { Hazards } from './Hazards';
import { GeoBuilder, KIND } from '../models/GeoBuilder';
import { SKINS, createDrone } from '../models/drone';
import { PALETTE, col } from '../style/palette';
import { FREE } from '../game/levels';
import { GLSL_COMMON, additive, inkHullMaterial, shared, toonMaterial } from '../style/toon';

type Spawned = 'drone' | 'gunner' | 'disc' | 'gold' | 'barrel';
/** A `part` is a weak spot of the boss and a `mini` one of its small drones; the boss moves both itself. */
export type Kind = Spawned | 'part' | 'mini';
export const VALUE: Record<Kind, number> = { drone: 100, gunner: 250, disc: 200, gold: 500, barrel: 150, part: 1000, mini: 300 };
const RADIUS: Record<Spawned, number> = { drone: 2.6, gunner: 2.6, disc: 2.8, gold: 2.2, barrel: 2.2 };
const POOL: Record<Spawned, number> = { drone: 12, gunner: 5, disc: 6, gold: 3, barrel: 6 };
const SPAWN_Z = -270;

export interface Target {
  kind: Kind;
  group: Group;
  radius: number;
  alive: boolean;
  home: Vector3;
  phase: number;
  sway: number;
  /** Hits left before it breaks. */
  hp: number;
}

function barrel() {
  const b = new GeoBuilder();
  const rows = ['#2b2233', '#8f2f2a', '#f0f', '#a83a2c', '#f0f', '#8f2f2a', '#2b2233'];
  b.lathe([[0, -1.5], [1, -1.5], [1.08, -0.6], [1.08, -0.42], [1.08, 0.42], [1.08, 0.6], [1, 1.5], [0, 1.5]], 16, (r) =>
    r === 2 || r === 4 ? b.paint(PALETTE.orange, 1.7, KIND.emissive) : b.paint(rows[r]),
  );
  for (const s of [-1, 1]) b.paint('#ffd23c', 1.3, KIND.emissive).box(0, 0, s * 1.08, 0.5, 0.5, 0.08);
  return solid(b);
}

function goldPrize() {
  const b = new GeoBuilder();
  b.paint('#F0A21E').lathe([[0, -1.5], [1.05, 0], [0, 1.5]], 6);
  b.paint('#ffe08a', 1.5, KIND.emissive).lathe([[1.5, -0.08], [1.62, 0], [1.5, 0.08], [1.4, 0], [1.5, -0.08]], 28);
  return solid(b);
}

function solid(b: GeoBuilder) {
  const g = b.build(true);
  const group = new Group();
  group.add(new Mesh(g, toonMaterial({ gloss: 0.8, hero: true })), new Mesh(g, inkHullMaterial(1.2)));
  return group;
}

/** The magenta bullseye from the moodboard. */
function disc() {
  const m = new ShaderMaterial({
    ...additive,
    side: DoubleSide,
    uniforms: { ...shared, uMagenta: { value: col('#ff0a90') } },
    vertexShader: `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform vec3 uMagenta; varying vec2 vP;
      void main() {
        float r = length(vP), aa = fwidth(r) * 1.3, a = 0.0, a2 = atan(vP.y, vP.x);
        for (int i = 0; i < 3; i++) { float at = 0.75 + float(i) * 0.8; a += 1.0 - smoothstep(0.10, 0.10 + aa, abs(r - at)); }
        float cross_ = (1.0 - smoothstep(0.05, 0.05 + aa, min(abs(vP.x), abs(vP.y)))) * step(1.8, r) * step(r, 2.75);
        float dot_ = 1.0 - smoothstep(0.25, 0.25 + aa, r);
        float sweep = pow(fract((a2 + uTime * 5.0) / 6.28318), 4.0) * step(r, 2.35) * 0.35;
        vec3 c = uMagenta * (1.5 + dot_ * 2.0) + vec3(0.7) * dot_;
        gl_FragColor = vec4(c, clamp(a + cross_ + dot_ + sweep + 0.10 * step(r, 2.35) + exp(-abs(r - 2.35) * 4.0) * 0.3, 0.0, 1.0) * smoothstep(3.0, 2.7, r));
      }`,
  });
  const g = new Group();
  g.add(new Mesh(new PlaneGeometry(6.2, 6.2), m));
  return g;
}

/** Spawns hoops and targets ahead, moves them past the player and reuses them. */
export class TargetField {
  readonly group = new Group();
  readonly targets: Target[] = [];
  readonly hoops: { hoop: StuntHoop; active: boolean; passed: boolean; flash: number }[] = [];
  /** How busy the course is; set per level. */
  course: { gap: number; mix: [number, number]; guns: number; walls: number; canyon?: boolean } = FREE;
  readonly hazards = new Hazards();
  private untilNext = 0;
  private beat = 0;

  constructor(private random: () => number = Math.random) {
    this.group.add(this.hazards.group);
    const proto: Record<Spawned, Group> = { drone: createDrone(SKINS.rival, { hero: true, ink: 1 }).group, gunner: createDrone(SKINS.mini, { hero: true, ink: 1.2 }).group, disc: disc(), gold: goldPrize(), barrel: barrel() };
    for (const kind of Object.keys(POOL) as Spawned[]) {
      for (let i = 0; i < POOL[kind]; i++) {
        const group = proto[kind].clone(); // geometry and materials stay shared
        group.visible = false;
        this.group.add(group);
        this.targets.push({ kind, group, radius: RADIUS[kind], alive: false, home: new Vector3(), phase: 0, sway: 0, hp: 1 });
      }
    }
    for (let i = 0; i < 4; i++) {
      const hoop = new StuntHoop();
      hoop.group.visible = false;
      this.group.add(hoop.group);
      this.hoops.push({ hoop, active: false, passed: false, flash: 0 });
    }
  }

  clear() {
    for (const t of this.targets) this.retire(t);
    for (const h of this.hoops) h.active = h.hoop.group.visible = false;
    this.hazards.clear();
    this.untilNext = 0;
    this.beat = 0;
  }

  retire(t: Target) {
    t.alive = t.group.visible = false;
  }

  addPart(t: Target) {
    this.group.add(t.group);
    this.targets.push(t);
  }

  /** One wide hoop across the whole street. */
  putFinish(z: number) {
    for (const h of this.hoops) if (h.hoop.group.position.z < z + 60) h.active = h.hoop.group.visible = false;
    this.putHoop(0, 2.7, z, 2.3);
  }

  put(kind: Spawned, x: number, y: number, z: number, sway = 0) {
    const armed = kind === 'drone' && this.random() < this.course.guns;
    const t = (armed && this.targets.find((q) => q.kind === 'gunner' && !q.alive)) || this.targets.find((q) => q.kind === kind && !q.alive);
    if (!t) return;
    t.alive = t.group.visible = true;
    // everything stays where the drone can line up with it
    const reach = 10 - sway;
    t.home.set(MathUtils.clamp(x, -reach, reach), MathUtils.clamp(y, -4, 9.5), z);
    t.hp = 1;
    t.phase = this.random() * 6.28;
    t.sway = sway;
    t.group.position.copy(t.home);
    t.group.rotation.set(0, 0, 0);
    if (t.kind === 'gunner') this.hazards.arm(t, 1.7 + this.random() * 0.6);
  }

  putHoop(x: number, y: number, z: number, scale = 1) {
    const h = this.hoops.find((q) => !q.active);
    if (!h) return;
    h.active = h.hoop.group.visible = true;
    h.passed = false;
    h.flash = 0;
    h.hoop.flash = 0;
    h.hoop.group.position.set(x, y, z);
    h.hoop.group.scale.setScalar(scale);
  }

  /** One group of things to do. Hoops alternate with targets so combos can chain. */
  private spawn() {
    const r = this.random;
    const x = (r() - 0.5) * 15;
    const y = -2 + r() * 10;
    const z = SPAWN_Z;
    if (this.beat > 1 && r() < this.course.walls) {
      this.beat++;
      return this.hazards.spawn(z, !!this.course.canyon, r);
    }
    if (this.beat++ % 2 === 0) {
      this.putHoop(x, y, z);
      if (r() < 0.3) this.put('gold', -x * 1.15, 9 - y * 0.8, z - 26);
      else this.put('drone', x + (r() - 0.5) * 5, y + 1, z - 34, 2);
      return;
    }
    const pick = r();
    const [trio, discs] = this.course.mix;
    if (pick < trio) {
      for (let i = 0; i < 3; i++) this.put('drone', x * 0.6 + (i - 1) * 6.5, y + (i % 2) * 2.5, z - i * 7, 1);
    } else if (pick < trio + discs) {
      this.put('disc', 0, y, z, 6);
      this.put('disc', 0, 7 - y * 0.6, z - 24, 5);
    } else {
      this.put('barrel', x * 0.7, y, z);
      this.put('drone', x * 0.7 - 6, y + 1.5, z - 5, 1);
      this.put('drone', x * 0.7 + 6, y - 1, z + 4, 1);
      if (r() < 0.5) this.put('barrel', x * 0.7 + 3, y + 6, z - 8);
    }
  }

  update(dt: number, metres: number, time: number, player: Vector3, spawning: boolean) {
    this.untilNext -= metres;
    if (spawning && this.untilNext <= 0) {
      this.spawn();
      this.untilNext = this.course.gap;
    }
    const events = { hoops: 0, crash: null as Target | null };
    for (const t of this.targets) {
      if (!t.alive || t.kind === 'part' || t.kind === 'mini') continue;
      t.home.z += metres;
      const s = Math.sin(time * (t.kind === 'disc' ? 1.1 : 0.8) + t.phase);
      const before = t.group.position.x;
      t.group.position.set(t.home.x + s * t.sway, t.home.y + Math.sin(time * 1.6 + t.phase * 2) * 0.5, t.home.z);
      if (t.kind === 'drone' || t.kind === 'gunner') t.group.rotation.set(0.12, Math.PI, (t.group.position.x - before) * 2);
      if (t.kind === 'gold') t.group.rotation.set(0.35, time * 3, 0.2);
      if (t.kind === 'barrel') t.group.rotation.set(time * 0.9, t.phase, 0.5);
      // swept over the distance travelled this frame, so nothing slips through at high speed
      const dx = t.group.position.x - player.x;
      const dy = t.group.position.y - player.y;
      if (t.home.z > -1.6 && t.home.z - metres < 1.6 && Math.hypot(dx, dy) < t.radius * 0.45 + 1) events.crash = t;
      if (t.home.z > 14) this.retire(t);
    }
    for (const h of this.hoops) {
      if (!h.active) continue;
      const p = h.hoop.group.position;
      p.z += metres;
      if (!h.passed && p.z >= 0) {
        h.passed = true;
        if (Math.hypot(p.x - player.x, p.y - player.y) < h.hoop.radius * h.hoop.group.scale.x + 0.8) {
          events.hoops++;
          h.flash = 1;
        }
      }
      if (h.flash > 0) {
        h.flash = Math.max(0, h.flash - dt * 2.5);
        h.hoop.flash = h.flash;
      }
      if (p.z > 12) h.active = h.hoop.group.visible = false;
    }
    return events;
  }
}
