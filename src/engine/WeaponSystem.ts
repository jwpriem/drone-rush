import {
  AddEquation, BufferGeometry, CustomBlending, DoubleSide, Float32BufferAttribute, Group, Mesh, OneFactor, OneMinusSrcAlphaFactor,
  PlaneGeometry, ShaderMaterial, SrcAlphaFactor, Vector3, ZeroFactor,
} from 'three';
import { laserBeam } from './Effects';
import type { Target, TargetField } from './TargetField';
import { Gear, gear } from '../game/shop';
import { PALETTE, col } from '../style/palette';
import { GLSL_COMMON, additive, shared } from '../style/toon';

const BOLT_SPEED = 330;
const BOLT_LENGTH = 7;
const LOCK_RANGE = 140;

interface Bolt {
  mesh: Mesh;
  uniforms: Record<string, { value: number[] }>;
  pos: Vector3;
  dir: Vector3;
  lock: Target | null;
  life: number;
}

/** Comic explosion: hot core, hard-edged pink and cyan puffs, black shards and long sparks. */
class Explosion {
  readonly group = new Group();
  age = 1;
  private size = 1;
  private materials: ShaderMaterial[];

  constructor() {
    const base = { uAge: { value: 1 }, uSeed: { value: 0 }, uSize: { value: 1 } };
    const billboard = /* glsl */ `
      uniform float uSize; varying vec2 vP;
      void main() { vP = position.xy * 2.0; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); c.xy += vP * uSize; c.z += 1.0; gl_Position = projectionMatrix * c; }`;
    const overlay = {
      transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation,
      blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    } as const;
    const puffs = new ShaderMaterial({
      ...overlay,
      uniforms: { ...shared, ...base, uPink: { value: col('#ff2d7d') }, uCyan: { value: col('#19c8d8') }, uOrange: { value: col('#ff7a1e') } },
      vertexShader: billboard,
      fragmentShader: /* glsl */ `
        ${GLSL_COMMON}
        uniform float uAge, uSeed; uniform vec3 uPink, uCyan, uOrange; varying vec2 vP;
        void main() {
          float grow = 1.0 - pow(1.0 - uAge, 3.0);
          vec4 best = vec4(0.0);
          for (int i = 0; i < 15; i++) {
            float k = float(i), h = hash(vec2(k, uSeed)), h2 = hash(vec2(uSeed, k + 4.0));
            float a = k * 2.399 + uSeed, d = sqrt(k / 15.0) * 0.52 * grow;
            float rad = (0.26 - 0.10 * k / 15.0 + 0.08 * h) * (0.35 + 0.65 * grow) * (1.0 - smoothstep(0.35 + 0.5 * h2, 1.0, uAge));
            vec2 q = vP - vec2(cos(a), sin(a)) * d;
            float r = length(q);
            if (r > rad || k < best.w) continue;
            vec3 tint = i < 5 ? mix(uOrange, vec3(1.0, 0.75, 0.25), h) : (h2 > 0.45 ? uPink : uCyan);
            float lit = step(0.0, dot(q / rad, normalize(vec2(-0.4, 0.9))) + 0.25 - r / rad * 0.2);
            float rim = step(rad - 0.018, r);
            best = vec4(mix(tint * mix(0.45, 1.05, lit), vec3(0.03, 0.015, 0.06), rim), k + 1.0);
          }
          float core = 1.0 - smoothstep(0.30, 0.32, length(vP) + 0.10 * noise(vP * 7.0 + uSeed) + uAge * 0.55);
          vec3 c = mix(best.rgb, vec3(1.7, 1.45, 0.85), core);
          gl_FragColor = vec4(c, max(step(0.5, best.w), core));
        }`,
    });
    const sparks = new ShaderMaterial({
      ...additive,
      uniforms: { ...shared, ...base, uOrange: { value: col('#ff8a2a') }, uCyan: { value: col(PALETTE.cyan) } },
      vertexShader: billboard.replace('vP * uSize', 'vP * uSize * 1.8'),
      fragmentShader: /* glsl */ `
        ${GLSL_COMMON}
        uniform float uAge, uSeed; uniform vec3 uOrange, uCyan; varying vec2 vP;
        void main() {
          float r = length(vP), k = (atan(vP.y, vP.x) / 6.28318 + 0.5) * 40.0, id = floor(k);
          float reach = (0.35 + 0.65 * hash(vec2(id, uSeed))) * (1.0 - pow(1.0 - uAge, 3.0));
          float s = (1.0 - smoothstep(0.05, 0.22, abs(fract(k) - 0.5))) * step(r, reach) * smoothstep(reach * 0.35, reach, r);
          float ring = (1.0 - smoothstep(0.0, 0.03, abs(r - uAge * 0.95))) * (1.0 - uAge);
          vec3 c = mix(uOrange, uCyan, step(0.75, hash(vec2(id, uSeed + 3.0)))) * 1.7;
          gl_FragColor = vec4(mix(c, vec3(1.3, 1.0, 0.9), ring), max(s * (1.0 - uAge), ring * 0.8));
        }`,
    });
    // shards: each triangle carries its own direction in `aDir`
    const pos: number[] = [];
    const dir: number[] = [];
    for (let i = 0; i < 22; i++) {
      const a = i * 2.399;
      const y = 1 - (2 * (i + 0.5)) / 22;
      const q = Math.sqrt(1 - y * y);
      const s = 0.05 + ((i * 7) % 5) * 0.018;
      for (let k = 0; k < 3; k++) {
        const t = (k / 3) * 6.283 + i;
        pos.push(Math.cos(t) * s, Math.sin(t) * s * (0.6 + (i % 3) * 0.4), 0);
        dir.push(Math.cos(a) * q, y, Math.sin(a) * q);
      }
    }
    const shardGeo = new BufferGeometry();
    shardGeo.setAttribute('position', new Float32BufferAttribute(pos, 3));
    shardGeo.setAttribute('aDir', new Float32BufferAttribute(dir, 3));
    const shards = new ShaderMaterial({
      side: DoubleSide,
      uniforms: { ...base },
      vertexShader: /* glsl */ `
        attribute vec3 aDir; uniform float uAge, uSize;
        void main() {
          float g = 1.0 - pow(1.0 - uAge, 2.5), a = uAge * 9.0 + aDir.x * 6.0;
          vec3 p = position * (1.0 - uAge); p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;
          p += aDir * (0.15 + g * 1.15); p.y -= uAge * uAge * 0.5;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p * uSize, 1.0);
        }`,
      fragmentShader: `void main() { gl_FragColor = vec4(0.035, 0.02, 0.07, 0.0); }`,
    });
    const quad = new PlaneGeometry(1, 1);
    this.materials = [puffs, sparks, shards];
    for (const [g, m] of [[shardGeo, shards], [quad, puffs], [quad, sparks]] as const) {
      const mesh = new Mesh<BufferGeometry, ShaderMaterial>(g, m);
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
    this.group.visible = false;
  }

  start(p: Vector3, size: number) {
    this.group.position.copy(p);
    this.group.visible = true;
    this.age = 0;
    this.size = size;
    const seed = Math.random() * 50;
    for (const m of this.materials) {
      m.uniforms.uSeed.value = seed;
      m.uniforms.uSize.value = size;
      m.uniforms.uAge.value = 0;
    }
  }

  update(dt: number, metres: number) {
    if (!this.group.visible) return;
    this.age += dt / (0.55 + this.size * 0.045);
    this.group.position.z += metres * 0.45; // drifts with the city, slowly enough to be seen
    for (const m of this.materials) m.uniforms.uAge.value = Math.min(this.age, 1);
    if (this.age >= 1 || this.group.position.z > 5) this.group.visible = false;
  }
}

export class WeaponSystem {
  readonly group = new Group();
  /** Nearest target straight ahead, if any, and the one behind it for the second laser. */
  locked: Target | null = null;
  private second: Target | null = null;
  gear: Gear = gear({});
  /** How much of the standard aim assist is taken away, in metres. */
  strict = 0;
  private bolts: Bolt[] = [];
  private explosions = Array.from({ length: 12 }, () => new Explosion());
  private fuses: { target: Target; time: number }[] = [];
  /** Hits in the last step on something that is still standing. */
  dents = 0;
  private cooldown = 0;
  private side = 1;
  private tmp = new Vector3();

  constructor(private field: TargetField) {
    for (let i = 0; i < 24; i++) {
      const mesh = laserBeam([0, 0, 0], [0, 0, 1], i % 2 ? PALETTE.magenta : PALETTE.cyan, 0.15);
      mesh.visible = false;
      this.group.add(mesh);
      this.bolts.push({ mesh, uniforms: (mesh.material as ShaderMaterial).uniforms, pos: new Vector3(), dir: new Vector3(), lock: null, life: 0 });
    }
    for (const e of this.explosions) this.group.add(e.group);
  }

  clear() {
    for (const b of this.bolts) {
      b.life = 0;
      b.mesh.visible = false;
    }
    for (const e of this.explosions) e.group.visible = false;
    this.fuses.length = 0;
    this.locked = this.second = null;
    this.cooldown = 0;
  }

  /** Locks the nearest target straight ahead of the drone. The lane is wider than the target, so close is good enough. */
  aim(from: Vector3) {
    this.locked = this.second = null;
    for (const t of this.field.targets) {
      const p = t.group.position;
      if (!t.alive || p.z > -5 || p.z < -LOCK_RANGE) continue;
      if (Math.hypot(p.x - from.x, p.y - from.y) > t.radius + this.gear.aimAssist - this.strict) continue;
      if (!this.locked || p.z > this.locked.group.position.z) {
        this.second = this.locked;
        this.locked = t;
      } else if (!this.second || p.z > this.second.group.position.z) this.second = t;
    }
  }

  /** Returns true when a bolt left the cannon. */
  fire(from: Vector3) {
    if (this.cooldown > 0 || !this.shoot(from, this.locked)) return false;
    if (this.gear.twin) this.shoot(from, this.second ?? this.locked);
    this.cooldown = this.gear.cooldown;
    return true;
  }

  private shoot(from: Vector3, target: Target | null) {
    const i = this.bolts.findIndex((b, k) => b.life <= 0 && k % 2 === (this.side > 0 ? 0 : 1));
    if (i < 0) return false;
    const b = this.bolts[i];
    b.pos.set(from.x + this.side * 0.75, from.y - 0.35, from.z - 2.6);
    this.side *= -1;
    b.lock = target;
    b.dir.set(0, 0, -1);
    b.life = 0.55;
    b.mesh.visible = true;
    return true;
  }

  explode(p: Vector3, size: number) {
    const e = this.explosions.find((q) => !q.group.visible) ?? this.explosions.reduce((a, q) => (q.age > a.age ? q : a));
    e.start(p, size);
  }

  /** Destroys a target; barrels light the fuse of everything close by. */
  destroy(t: Target) {
    if (!t.alive) return;
    this.field.retire(t);
    this.explode(t.group.position, t.kind === 'barrel' || t.kind === 'part' ? 9 : 4.6);
    if (t.kind !== 'barrel') return;
    for (const o of this.field.targets) {
      if (o.alive && o.kind !== 'part' && o.group.position.distanceTo(t.group.position) < 17) this.fuses.push({ target: o, time: 0.09 + Math.random() * 0.12 });
    }
  }

  /** Moves everything and returns the targets destroyed in this step. */
  update(dt: number, metres: number) {
    const hits: { target: Target; chained: boolean }[] = [];
    this.cooldown -= dt;
    this.dents = 0;
    for (const b of this.bolts) {
      if (b.life <= 0) continue;
      b.life -= dt;
      if (b.lock?.alive) {
        this.tmp.copy(b.lock.group.position).sub(b.pos);
        if (this.tmp.z < 0) b.dir.lerp(this.tmp.normalize(), 1 - Math.exp(-14 * dt)).normalize();
      }
      const step = BOLT_SPEED * dt;
      for (const t of this.field.targets) {
        if (!t.alive) continue;
        // closest approach on this step's path, widened by how far the target itself moved
        this.tmp.copy(t.group.position).sub(b.pos);
        const along = Math.min(Math.max(this.tmp.dot(b.dir), 0), step + metres);
        if (this.tmp.addScaledVector(b.dir, -along).length() < t.radius) {
          b.life = 0;
          if (--t.hp > 0) {
            this.explode(this.tmp.copy(b.pos).addScaledVector(b.dir, along), 1.5);
            this.dents++;
          } else {
            this.destroy(t);
            hits.push({ target: t, chained: false });
          }
          break;
        }
      }
      b.pos.addScaledVector(b.dir, step);
      b.mesh.visible = b.life > 0;
      b.uniforms.uTo.value = [b.pos.x - b.dir.x * BOLT_LENGTH, b.pos.y - b.dir.y * BOLT_LENGTH, Math.min(b.pos.z - b.dir.z * BOLT_LENGTH, 0)];
      b.uniforms.uFrom.value = b.pos.toArray();
    }
    for (let i = this.fuses.length - 1; i >= 0; i--) {
      const f = this.fuses[i];
      f.time -= dt;
      if (f.time > 0) continue;
      this.fuses.splice(i, 1);
      if (!f.target.alive) continue;
      this.destroy(f.target);
      hits.push({ target: f.target, chained: true });
    }
    for (const e of this.explosions) e.update(dt, metres);
    return hits;
  }
}
