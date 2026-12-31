import { DoubleSide, Group, MathUtils, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { laserBeam } from './Effects';
import type { Target, TargetField } from './TargetField';
import type { BossName } from '../game/levels';
import { BOSS_SKINS, GENERATOR_X, createBoss, createWeakSpot } from '../models/boss';
import { SKINS, createDrone } from '../models/drone';
import { PALETTE, col } from '../style/palette';
import { GLSL_COMMON, additive, shared } from '../style/toon';

const HOME_Z = -30;
const SCALE = 1.15;
const BALL_RADIUS = 1.5;

/** What makes one boss harder than the other. */
const TRAITS = {
  storm: { generator: 26, core: 50, ball: 25, wait: 2.6, angry: 1.8, laser: false, minis: 0 },
  volcano: { generator: 38, core: 80, ball: 29, wait: 3.4, angry: 2.8, laser: true, minis: 3 },
} satisfies Record<BossName, object>;

const MINI_SCALE = 0.62;
const MINI_HP = 3;
const MINI_WAIT = 9; // seconds before new ones come
const CHARGE = 0.8; // how long the red line warns before the laser fires
const BOLTS = 4;
const BOLT_SPEED = 75;
const BOLT_LENGTH = 6;

interface Shot {
  mesh: Mesh;
  dir: Vector3;
  speed: number;
  radius: number;
  active: boolean;
}
interface Mini {
  target: Target;
  /** Seconds since it left the boss. */
  age: number;
  wait: number;
}

export function ballMaterial(hex: string) {
  return new ShaderMaterial({
    ...additive,
    side: DoubleSide,
    uniforms: { ...shared, uColor: { value: col(hex) } },
    vertexShader: `varying vec2 vP; void main() { vP = position.xy; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); c.xy += position.xy * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * c; }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform vec3 uColor; varying vec2 vP;
      void main() {
        float r = length(vP) / ${BALL_RADIUS.toFixed(1)}, a = atan(vP.y, vP.x);
        float edge = 0.86 + 0.14 * noise(vec2(a * 3.0, uTime * 9.0));
        float body = 1.0 - smoothstep(edge - 0.05, edge, r), core = 1.0 - smoothstep(0.42, 0.48, r);
        gl_FragColor = vec4(mix(uColor * 1.5, vec3(1.8, 1.5, 0.9), core), clamp(body + exp(-r * 1.8) * 0.6, 0.0, 1.0) * smoothstep(2.0, 1.5, r));
      }`,
  });
}

/**
 * Two generators protect the core. Once both are gone the shutters open and the core can be shot.
 * The volcano boss also fires a laser, sends out mini drones, and closes its shutters once more halfway the core.
 */
export class Boss {
  readonly group = new Group();
  active = false;
  /** True once the core is gone; the wreck keeps exploding for a moment. */
  dead = false;
  private traits;
  private body;
  private generators: Target[];
  private core: Target;
  private balls: Shot[] = [];
  private sparks: Shot[] = [];
  private bolts: Shot[] = [];
  private minis: Mini[] = [];
  private warning: Mesh | null = null;
  private aim = { from: new Vector3(), to: new Vector3(), charge: 0, bolts: 0, wait: 0, side: 1 };
  private miniWait = 0;
  private wave = false; // are there minis left of the last group
  private guarded = false; // shutters closed for the second time
  private age = 0;
  private drift = 0;
  private calm = 1; // multiplies the time between attacks
  /** Second phase: faster, and three balls at a time. */
  private rage = false;
  private wait = 0;
  private side = 1;
  private open = 0;
  private flinch = 0;
  private total = 1;
  private coreFull = 1;
  private tmp = new Vector3();

  constructor(field: TargetField, name: BossName) {
    this.traits = TRAITS[name];
    this.body = createBoss(BOSS_SKINS[name]);
    const enlist = (kind: 'part' | 'mini', group: Group, radius: number): Target => {
      group.visible = false;
      const t: Target = { kind, group, radius, alive: false, home: new Vector3(), phase: 0, sway: 0, hp: 0 };
      field.addPart(t);
      return t;
    };
    const spot = (radius: number, hex: string) => enlist('part', createWeakSpot(radius, hex), radius + 0.5);
    this.generators = [spot(1.7, PALETTE.cyan), spot(1.7, PALETTE.cyan)];
    this.core = spot(1.5, '#ff2d6a');

    const quad = new PlaneGeometry(BALL_RADIUS * 4, BALL_RADIUS * 4);
    const pool = (list: Shot[], count: number, speed: number, radius: number, make: () => Mesh) => {
      for (let i = 0; i < count; i++) {
        const mesh = make();
        mesh.visible = false;
        mesh.frustumCulled = false;
        list.push({ mesh, dir: new Vector3(), speed, radius, active: false });
        this.group.add(mesh);
      }
    };
    const plasma = ballMaterial('#ff7a1e');
    pool(this.balls, 12, this.traits.ball, BALL_RADIUS, () => new Mesh(quad, plasma));
    if (this.traits.laser) {
      pool(this.bolts, 8, BOLT_SPEED, 0.5, () => laserBeam([0, 0, 0], [0, 0, 1], '#ff2d3a', 0.34));
      this.warning = laserBeam([0, 0, 0], [0, 0, 1], '#ff2d3a', 0.1);
      this.group.add(this.warning);
    }
    if (this.traits.minis) {
      const spark = ballMaterial('#ff2d6a');
      pool(this.sparks, 6, 24, 0.7, () => {
        const m = new Mesh(quad, spark);
        m.scale.setScalar(0.5);
        return m;
      });
      const proto = createDrone(SKINS.mini, { hero: true, ink: 1 }).group;
      for (let i = 0; i < this.traits.minis; i++) {
        const group = proto.clone();
        group.scale.setScalar(MINI_SCALE);
        this.minis.push({ target: enlist('mini', group, 2), age: 0, wait: 0 });
      }
    }
    this.body.group.scale.setScalar(SCALE);
    this.group.add(this.body.group);
    this.clear();
  }

  private get shots() {
    return [...this.balls, ...this.sparks, ...this.bolts];
  }

  private disarm() {
    for (const b of this.shots) b.active = b.mesh.visible = false;
    if (this.warning) this.warning.visible = false;
    this.aim.charge = this.aim.bolts = 0;
  }

  clear() {
    this.active = this.dead = this.wave = this.guarded = false;
    this.body.group.visible = false;
    this.disarm();
    for (const t of [...this.generators, this.core, ...this.minis.map((m) => m.target)]) t.alive = t.group.visible = false;
  }

  /** `power` is how much faster than a new drone the player shoots; it is partly made up for, so upgrades still help. */
  start(power: number, health = 1, calm = 1) {
    this.clear();
    const factor = (1 + (power - 1) * 0.5) * health;
    this.calm = calm;
    this.rage = false;
    this.drift = 0;
    this.active = this.body.group.visible = true;
    this.age = this.open = this.flinch = 0;
    this.wait = 1.5;
    this.aim.wait = 4;
    this.miniWait = 3;
    for (const g of this.generators) {
      g.hp = Math.round(this.traits.generator * factor);
      g.alive = g.group.visible = true;
    }
    this.coreFull = this.core.hp = Math.round(this.traits.core * factor);
    this.total = this.health();
  }

  private health() {
    return [...this.generators, this.core].reduce((t, g) => t + Math.max(0, g.hp), 0);
  }
  /** The generators are gone, so the boss gets angry. */
  private get angry() {
    return this.generators.every((g) => !g.alive);
  }
  /** What the player has to do now. */
  get task() {
    if (this.dead) return 'Verslagen!';
    if (this.guarded) return 'Versla de mini-drones!';
    return this.angry ? 'Raak het rode hart!' : 'Raak de blauwe bollen!';
  }
  /** 1 when fresh, 0 when beaten. */
  get left() {
    return this.health() / this.total;
  }
  get position() {
    return this.body.group.position;
  }

  struck() {
    this.flinch = 1;
  }

  /** Returns what happened in this step, for the sounds and the rules. */
  update(dt: number, time: number, player: Vector3, dodging: boolean) {
    const events = { hit: false, threw: false, fell: false, raged: false, charging: false, zapped: false, wave: false, cleared: false };
    if (!this.active) return events;
    this.age += dt;
    this.flinch = Math.max(0, this.flinch - dt * 9);
    const p = this.position;
    const angry = this.angry;
    if (this.dead) {
      p.y -= dt * (3 + this.age * 5);
      p.z -= dt * 10;
      this.body.group.rotation.z += dt * 0.7;
      this.body.group.rotation.x += dt * 0.35;
    } else {
      const arrive = 1 - Math.pow(1 - Math.min(this.age / 2.6, 1), 3);
      if (!this.rage && this.left <= 0.5) {
        this.rage = events.raged = true;
        this.wait = 1.2;
      }
      this.drift += dt * (this.rage ? 1.05 : angry ? 0.85 : 0.6);
      p.set(Math.sin(this.drift) * (this.rage ? 4 : 3), 2.6 + Math.sin(this.drift * 1.7) * 2.2 + (1 - arrive) * 24, HOME_Z - (1 - arrive) * 110);
      this.body.group.rotation.set(0.05 + this.flinch * 0.03, Math.sin(this.age * 0.5) * 0.08, -Math.cos(this.drift) * 0.09 + Math.sin(time * 60) * this.flinch * 0.012);

      const fighting = arrive === 1;
      if (this.minis.length && fighting) this.fly(dt, time, player, events);
      this.generators.forEach((g, i) => this.pin(g, (i ? 1 : -1) * GENERATOR_X, 0, 0.9, time));
      if (this.core.alive && this.minis.length && !this.wave && this.miniWait !== Infinity && this.core.hp <= this.coreFull / 2) {
        // hides once more, until the last mini drones are gone
        this.guarded = true;
        this.core.alive = this.core.group.visible = false;
        this.miniWait = 0;
      }
      if (angry && !this.guarded && !this.core.alive && this.core.hp > 0) this.core.alive = this.core.group.visible = true;
      if (this.core.alive) this.pin(this.core, 0, -0.5, 2.7, time);
      else if (this.core.hp <= 0) {
        this.dead = events.fell = true;
        this.age = 0;
        this.disarm();
        for (const m of this.minis) m.target.alive = m.target.group.visible = false;
      }

      if (fighting && !this.dead) {
        this.wait -= dt;
        if (this.wait <= 0 && !this.aim.charge && !this.aim.bolts) {
          this.wait = (angry ? this.traits.angry : this.traits.wait) * (this.rage ? 0.85 : 1) * this.calm;
          events.threw = this.throwBall(player);
          if (this.rage) for (const x of [-6.5, 6.5]) this.throwBall(this.tmp.set(player.x + x, player.y, 0), false);
        }
        if (this.warning) this.shootLaser(dt, player, events);
      }
    }
    this.open = MathUtils.damp(this.open, angry && !this.guarded ? 1 : 0, 5, dt);
    this.body.shutters.forEach((s, i) => s.position.set((i ? 1 : -1) * this.open * 1.75, 0, -this.open * 0.3));

    for (const b of this.shots) {
      if (!b.active) continue;
      const m = b.mesh.position;
      const before = m.z;
      m.addScaledVector(b.dir, b.speed * dt);
      // swept, so a slow frame cannot carry a shot through the drone
      if (before < 1.2 && m.z > -1.2 && !dodging && Math.hypot(m.x - player.x, m.y - player.y) < b.radius + 0.7) {
        events.hit = true;
        b.active = false;
      }
      if (m.z > 9) b.active = false;
      b.mesh.visible = b.active;
    }
    for (const b of this.bolts) {
      if (b.active) this.stretch(b.mesh, this.tmp.copy(b.mesh.position).addScaledVector(b.dir, -BOLT_LENGTH), b.mesh.position);
    }
    return events;
  }

  /** Points a beam, which is drawn in world space. */
  private stretch(beam: Mesh, from: Vector3, to: Vector3) {
    const { uniforms } = beam.material as ShaderMaterial;
    uniforms.uFrom.value = to.toArray();
    uniforms.uTo.value = from.toArray();
  }

  /** Keeps a weak spot on the moving body; targets live in world space. */
  private pin(t: Target, x: number, y: number, z: number, time: number) {
    if (!t.alive) return;
    this.mount(t.group.position, x, y, z);
    t.group.scale.setScalar(SCALE + Math.sin(time * 6) * 0.05 + this.flinch * 0.12);
  }

  /** Turns a spot on the body into a place in the world. */
  private mount(out: Vector3, x: number, y: number, z: number) {
    return out.set(x, y, z).multiplyScalar(SCALE).applyEuler(this.body.group.rotation).add(this.position);
  }

  private launch(list: Shot[], from: Vector3, at: Vector3) {
    const b = list.find((q) => !q.active);
    if (!b) return false;
    b.mesh.position.copy(from);
    b.dir.copy(at).sub(from).normalize();
    b.active = b.mesh.visible = true;
    return true;
  }

  private throwBall(player: Vector3, turn = true) {
    if (turn) this.side *= -1;
    return this.launch(this.balls, this.mount(new Vector3(), this.side * 2.1, -2.7, 3), player);
  }

  /** A thin red line shows where the shots will go, so there is time to fly out of the way. */
  private shootLaser(dt: number, player: Vector3, events: { charging: boolean; zapped: boolean }) {
    const a = this.aim;
    this.mount(a.from, a.side * 3.4, -1.7, 3.9);
    if (a.charge > 0) {
      a.charge = Math.max(0, a.charge - dt);
      this.warning!.visible = a.charge > 0 && a.charge % 0.2 < 0.14;
      if (!a.charge) {
        a.bolts = BOLTS;
        a.wait = 0;
      }
    } else if ((a.wait -= dt) <= 0) {
      if (a.bolts) {
        events.zapped = this.launch(this.bolts, a.from, a.to);
        a.wait = --a.bolts ? 0.11 : (this.rage ? 3.2 : 4.6) * this.calm;
      } else {
        a.side *= -1;
        a.to.copy(player);
        a.charge = CHARGE;
        events.charging = true;
      }
    }
    if (a.charge) this.stretch(this.warning!, a.from, this.tmp.copy(a.to).sub(a.from).multiplyScalar(1.3).add(a.from));
  }

  /** Mini drones leave the boss as a group, hover in front of it and shoot small sparks. */
  private fly(dt: number, time: number, player: Vector3, events: { wave: boolean; cleared: boolean; threw: boolean }) {
    if (this.wave && this.minis.every((m) => !m.target.alive)) {
      this.wave = false;
      events.cleared = true;
      this.miniWait = this.guarded ? Infinity : MINI_WAIT; // the last group is not replaced
      this.guarded = false;
    }
    if (!this.wave && (this.miniWait -= dt) <= 0) {
      this.wave = events.wave = true;
      this.minis.forEach((m, i) => {
        m.age = -i * 0.25;
        m.wait = 3.5 + i * 2;
        m.target.hp = MINI_HP;
        m.target.alive = m.target.group.visible = true;
      });
    }
    this.minis.forEach(({ target: t }, i) => {
      if (!t.alive) return;
      const m = this.minis[i];
      m.age += dt;
      const out = MathUtils.smoothstep(m.age, 0, 1.4);
      const k = time * 0.9 + i * 2.1;
      const g = t.group;
      const before = g.position.x;
      this.tmp.set((i - 1) * 6.5 + Math.sin(k) * 2.4, 3 + Math.sin(k * 1.4) * 3.6, -19 + Math.cos(k) * 1.5);
      g.position.copy(this.position).lerp(this.tmp, out);
      g.scale.setScalar(MINI_SCALE * (0.3 + 0.7 * out));
      g.rotation.set(0.12, Math.PI, MathUtils.clamp((g.position.x - before) * 2, -0.6, 0.6));
      m.wait -= dt;
      if (m.wait <= 0) {
        m.wait = 6 * this.calm;
        events.threw = this.launch(this.sparks, g.position, player) || events.threw;
      }
    });
  }
}
