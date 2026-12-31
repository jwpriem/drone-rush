import { DoubleSide, Group, MathUtils, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import type { Target, TargetField } from './TargetField';
import { GENERATOR_X, createBoss, createWeakSpot } from '../models/boss';
import { PALETTE, col } from '../style/palette';
import { GLSL_COMMON, additive, shared } from '../style/toon';

const HOME_Z = -30;
const SCALE = 1.15;
const GENERATOR_HP = 26;
const CORE_HP = 50;
const BALL_SPEED = 25;
const BALL_RADIUS = 1.5;

interface Ball {
  mesh: Mesh;
  dir: Vector3;
  active: boolean;
}

function ballMaterial() {
  return new ShaderMaterial({
    ...additive,
    side: DoubleSide,
    uniforms: { ...shared, uColor: { value: col('#ff7a1e') } },
    vertexShader: `varying vec2 vP; void main() { vP = position.xy; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); c.xy += position.xy; gl_Position = projectionMatrix * c; }`,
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

/** Two generators protect the core. Once both are gone the shutters open and the core can be shot. */
export class Boss {
  readonly group = new Group();
  active = false;
  /** True once the core is gone; the wreck keeps exploding for a moment. */
  dead = false;
  private body = createBoss();
  private generators: Target[];
  private core: Target;
  private balls: Ball[] = [];
  private age = 0;
  private wait = 0;
  private side = 1;
  private open = 0;
  private flinch = 0;
  private total = 1;

  constructor(field: TargetField) {
    const spot = (radius: number, hex: string): Target => {
      const group = createWeakSpot(radius, hex);
      group.visible = false;
      const t: Target = { kind: 'part', group, radius: radius + 0.5, alive: false, home: new Vector3(), phase: 0, sway: 0, hp: 0 };
      field.addPart(t);
      return t;
    };
    this.generators = [spot(1.7, PALETTE.cyan), spot(1.7, PALETTE.cyan)];
    this.core = spot(1.5, '#ff2d6a');
    const quad = new PlaneGeometry(BALL_RADIUS * 4, BALL_RADIUS * 4);
    const material = ballMaterial();
    for (let i = 0; i < 6; i++) {
      const mesh = new Mesh(quad, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.balls.push({ mesh, dir: new Vector3(), active: false });
      this.group.add(mesh);
    }
    this.body.group.scale.setScalar(SCALE);
    this.group.add(this.body.group);
    this.clear();
  }

  clear() {
    this.active = this.dead = false;
    this.body.group.visible = false;
    for (const b of this.balls) b.active = b.mesh.visible = false;
    for (const t of [...this.generators, this.core]) t.alive = t.group.visible = false;
  }

  /** `power` is how much faster than a new drone the player shoots; it is partly made up for, so upgrades still help. */
  start(power: number) {
    this.clear();
    const factor = 1 + (power - 1) * 0.5;
    this.active = this.body.group.visible = true;
    this.age = this.open = this.flinch = 0;
    this.wait = 1.5;
    for (const g of this.generators) {
      g.hp = Math.round(GENERATOR_HP * factor);
      g.alive = g.group.visible = true;
    }
    this.core.hp = Math.round(CORE_HP * factor);
    this.total = this.health();
  }

  private health() {
    return [...this.generators, this.core].reduce((t, g) => t + Math.max(0, g.hp), 0);
  }
  /** The generators are gone, so the core lies bare. */
  get exposed() {
    return this.generators.every((g) => !g.alive);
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

  /** Returns what happened: a ball thrown, the player hit, or the boss beaten. */
  update(dt: number, time: number, player: Vector3, dodging: boolean) {
    const events = { hit: false, threw: false, fell: false };
    if (!this.active) return events;
    this.age += dt;
    this.flinch = Math.max(0, this.flinch - dt * 9);
    const p = this.position;
    const angry = this.exposed;
    if (this.dead) {
      p.y -= dt * (3 + this.age * 5);
      p.z -= dt * 10;
      this.body.group.rotation.z += dt * 0.7;
      this.body.group.rotation.x += dt * 0.35;
    } else {
      const arrive = 1 - Math.pow(1 - Math.min(this.age / 2.6, 1), 3);
      const pace = angry ? 0.85 : 0.6;
      p.set(Math.sin(this.age * pace) * 3, 2.6 + Math.sin(this.age * pace * 1.7) * 2.2 + (1 - arrive) * 24, HOME_Z - (1 - arrive) * 110);
      this.body.group.rotation.set(0.05 + this.flinch * 0.03, Math.sin(this.age * 0.5) * 0.08, -Math.cos(this.age * pace) * 0.09 + Math.sin(time * 60) * this.flinch * 0.012);

      this.generators.forEach((g, i) => this.pin(g, (i ? 1 : -1) * GENERATOR_X, 0, 0.9, time));
      if (angry && !this.core.alive && this.core.hp > 0) {
        this.core.alive = this.core.group.visible = true;
      }
      if (this.core.alive) this.pin(this.core, 0, -0.5, 2.7, time);
      else if (this.core.hp <= 0) {
        this.dead = events.fell = true;
        this.age = 0;
        for (const b of this.balls) b.active = b.mesh.visible = false;
      }

      this.wait -= arrive === 1 ? dt : 0;
      if (this.wait <= 0 && !this.dead) {
        this.wait = angry ? 1.8 : 2.6;
        events.threw = this.throwBall(player);
      }
    }
    this.open = MathUtils.damp(this.open, angry ? 1 : 0, 5, dt);
    this.body.shutters.forEach((s, i) => s.position.set((i ? 1 : -1) * this.open * 1.75, 0, -this.open * 0.3));

    for (const b of this.balls) {
      if (!b.active) continue;
      const m = b.mesh.position;
      const before = m.z;
      m.addScaledVector(b.dir, BALL_SPEED * dt);
      // swept, so a slow frame cannot carry a ball through the drone
      if (before < 1.2 && m.z > -1.2 && !dodging && Math.hypot(m.x - player.x, m.y - player.y) < BALL_RADIUS + 0.7) {
        events.hit = true;
        b.active = false;
      }
      if (m.z > 9) b.active = false;
      b.mesh.visible = b.active;
    }
    return events;
  }

  /** Keeps a weak spot on the moving body; targets live in world space. */
  private pin(t: Target, x: number, y: number, z: number, time: number) {
    if (!t.alive) return;
    t.group.position.set(x, y, z).multiplyScalar(SCALE).applyEuler(this.body.group.rotation).add(this.position);
    t.group.scale.setScalar(SCALE +  Math.sin(time * 6) * 0.05 + this.flinch * 0.12);
  }

  private throwBall(player: Vector3) {
    const b = this.balls.find((q) => !q.active);
    if (!b) return false;
    this.side *= -1;
    const from = b.mesh.position.set(this.side * 2.1, -2.7, 3).multiplyScalar(SCALE).applyEuler(this.body.group.rotation).add(this.position);
    b.dir.copy(player).sub(from).normalize();
    b.active = b.mesh.visible = true;
    return true;
  }
}
