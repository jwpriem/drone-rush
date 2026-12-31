import { Group, Matrix4, Mesh, PlaneGeometry, Vector3 } from 'three';
import { ballMaterial } from './Boss';
import { GeoBuilder, KIND } from '../models/GeoBuilder';
import { inkHullMaterial, toonMaterial } from '../style/toon';

const WARN = 0.9; // seconds a gunner glows before it shoots
const SHOT_RADIUS = 0.8;
const ROCK_DROP = 0.17; // metres a rock falls for every metre it comes closer

type Look = 'fence' | 'pillar' | 'rock';
interface Block {
  look: Look;
  group: Group;
  active: boolean;
  /** Half the size of what can be hit. */
  w: number;
  h: number;
  home: Vector3;
  sway: number;
  phase: number;
}
interface Shot {
  mesh: Mesh;
  dir: Vector3;
  active: boolean;
}
/** Something that shoots, seen from here: only its place and whether it still flies. */
export interface Gunner {
  alive: boolean;
  group: Group;
}

function solid(b: GeoBuilder) {
  const g = b.build(true);
  const group = new Group();
  group.add(new Mesh(g, toonMaterial({ gloss: 0.3 })), new Mesh(g, inkHullMaterial(1.4)));
  return group;
}

/** Tall fence of light between two posts, with warning stripes. */
function fence() {
  const b = new GeoBuilder();
  for (const x of [-4.5, 4.5]) {
    b.paint('#2a2238').box(x, 0, 0, 0.9, 32, 0.9);
    for (let y = -14; y <= 14; y += 4) b.paint('#ffb52e', 1.3, KIND.emissive).box(x, y, 0.48, 0.92, 1.2, 0.06);
  }
  for (let y = -15; y <= 15; y += 1.9) b.paint('#ff2d3a', 1.7, KIND.emissive).box(0, y, 0, 8.4, 0.32, 0.32);
  return solid(b);
}

/** Rough column of stone from the river to high above the drone. */
function pillar() {
  const b = new GeoBuilder();
  const ring = (y: number, r: number, k: number): [number, number, number][] =>
    Array.from({ length: 7 }, (_, i) => {
      const q = r * (0.86 + (((i * 37 + k * 53) % 10) / 10) * 0.28);
      return [Math.cos((i / 7) * 6.283) * q, y, Math.sin((i / 7) * 6.283) * q];
    });
  b.paint('#ffffff', 1.15, KIND.rock).loft([ring(-17, 5.4, 1), ring(-7, 4.4, 2), ring(2, 4.1, 3), ring(11, 4.5, 4), ring(24, 5.6, 5)]);
  return solid(b);
}

function rock() {
  const b = new GeoBuilder();
  const ring = (y: number, r: number, k: number): [number, number, number][] =>
    Array.from({ length: 6 }, (_, i) => {
      const q = r * (0.8 + (((i * 29 + k * 41) % 10) / 10) * 0.4);
      return [Math.cos((i / 6) * 6.283 + k) * q, y, Math.sin((i / 6) * 6.283 + k) * q];
    });
  b.paint('#ffffff', 1.25, KIND.rock).loft([ring(-1.9, 0.9, 1), ring(-0.8, 2, 2), ring(0.7, 2.1, 3), ring(1.9, 1, 4)]);
  b.with(new Matrix4().makeRotationZ(0.6), () => b.paint('#ffffff', 1, KIND.glow).box(0, 1.7, 0.6, 0.7, 0.9, 0.7, 0.3));
  return solid(b);
}

/** What a level puts in the way: fences, narrow gaps, falling rocks, and shots from red drones. Nothing here can be shot down. */
export class Hazards {
  readonly group = new Group();
  private blocks: Block[] = [];
  private shots: Shot[] = [];
  private guns: { from: Gunner; wait: number; glow: Mesh }[] = [];
  private tmp = new Vector3();

  constructor() {
    const add = (look: Look, model: Group, count: number, w: number, h: number) => {
      for (let i = 0; i < count; i++) {
        const group = model.clone();
        this.group.add(group);
        this.blocks.push({ look, group, active: false, w, h, home: new Vector3(), sway: 0, phase: 0 });
      }
    };
    add('fence', fence(), 4, 4.8, 16);
    add('pillar', pillar(), 4, 3.8, 24);
    add('rock', rock(), 6, 2.1, 2.1);
    const quad = new PlaneGeometry(6, 6);
    const glow = ballMaterial('#ff2d3a');
    const ball = () => {
      const m = new Mesh(quad, glow);
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    };
    for (let i = 0; i < 10; i++) {
      const mesh = ball();
      mesh.scale.setScalar(1.15); // looks bigger than it hits
      this.shots.push({ mesh, dir: new Vector3(), active: false });
    }
    for (let i = 0; i < 5; i++) this.guns.push({ from: { alive: false, group: new Group() }, wait: 0, glow: ball() });
    this.clear();
  }

  clear() {
    for (const o of [...this.blocks, ...this.shots]) o.active = false;
    for (const b of this.blocks) b.group.visible = false;
    for (const s of this.shots) s.mesh.visible = false;
    for (const g of this.guns) g.glow.visible = g.from.alive = false;
  }

  private put(look: Look, x: number, y: number, z: number, sway = 0, phase = 0) {
    const b = this.blocks.find((q) => q.look === look && !q.active);
    if (!b) return;
    b.active = b.group.visible = true;
    b.home.set(x, y, z);
    b.sway = sway;
    b.phase = phase;
    b.group.position.copy(b.home);
    if (look === 'rock') b.group.scale.setScalar(1.25);
  }

  /** One thing to fly around. There is always a way past that is wider than the drone. */
  spawn(z: number, canyon: boolean, r: () => number) {
    const x = (r() - 0.5) * 11;
    if (canyon && r() < 0.5) {
      for (let i = 0; i < 3; i++) this.put('rock', (r() - 0.5) * 18, r() * 7, z - i * 17);
    } else if (r() < 0.5) {
      // a gap between two walls
      const [look, half] = canyon ? (['pillar', 3.8] as const) : (['fence', 4.8] as const);
      for (const s of [-1, 1]) this.put(look, x + s * (4.6 + half), 2, z);
    } else this.put(canyon ? 'pillar' : 'fence', 0, 2, z, 7, r() * 6.28);
  }

  /** Lets a target shoot once on its way in. */
  arm(from: Gunner, wait: number) {
    const g = this.guns.find((q) => !q.from.alive);
    if (g) Object.assign(g, { from, wait });
  }

  /** `speed` is how fast shots come closer. */
  update(dt: number, metres: number, time: number, player: Vector3, speed: number) {
    const events = { crash: false, shot: false, fired: false, warned: false };
    for (const b of this.blocks) {
      if (!b.active) continue;
      const before = b.home.z;
      b.home.z += metres;
      const p = b.group.position;
      p.set(b.home.x + Math.sin(time * 0.9 + b.phase) * b.sway, b.home.y, b.home.z);
      if (b.look === 'rock') {
        p.y -= b.home.z * ROCK_DROP;
        b.group.rotation.set(time * 1.3 + b.home.x, b.home.x, time * 0.8);
      }
      if (before < 1.4 && b.home.z > -1.4 && Math.abs(p.x - player.x) < b.w + 1.1 && Math.abs(p.y - player.y) < b.h + 0.5) events.crash = true;
      if (b.home.z > 12) b.active = b.group.visible = false;
    }
    for (const g of this.guns) {
      const p = g.from.group.position;
      if (!g.from.alive || p.z > -32) {
        g.glow.visible = false;
        g.from = { alive: false, group: g.from.group };
        continue;
      }
      if (p.z < -190) continue;
      if (g.wait >= WARN && g.wait - dt < WARN) events.warned = true;
      g.wait -= dt;
      g.glow.visible = g.wait < WARN;
      g.glow.position.copy(p).setZ(p.z + 2.4);
      g.glow.scale.setScalar(Math.max(0.05, 1 - g.wait / WARN) * (2.7 + 0.5 * Math.sin(time * 40)));
      if (g.wait > 0) continue;
      const s = this.shots.find((q) => !q.active);
      if (s) {
        s.active = s.mesh.visible = events.fired = true;
        s.mesh.position.copy(g.glow.position);
        s.dir.copy(player).sub(s.mesh.position).normalize();
      }
      g.wait = 99; // one shot each
    }
    for (const s of this.shots) {
      if (!s.active) continue;
      const p = s.mesh.position;
      const before = p.z;
      p.addScaledVector(s.dir, speed * dt);
      // where the shot was when it passed the drone, so a fast one cannot skip it
      if (before < 0 && p.z >= 0) {
        this.tmp.copy(p).addScaledVector(s.dir, -p.z / s.dir.z);
        if (Math.hypot(this.tmp.x - player.x, this.tmp.y - player.y) < SHOT_RADIUS + 0.8) {
          events.shot = true;
          s.active = false;
        }
      }
      if (p.z > 9) s.active = false;
      s.mesh.visible = s.active;
    }
    return events;
  }
}

