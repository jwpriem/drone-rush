import { DoubleSide, Group, MathUtils, Matrix4, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import type { TargetField } from './TargetField';
import { rng } from './layout';
import { LAP, LAPS, Pickup, Track } from '../game/tracks';
import { GeoBuilder, KIND } from '../models/GeoBuilder';
import { DroneSkin, createDrone, flame, flameMaterial } from '../models/drone';
import { PALETTE, col } from '../style/palette';
import { GLSL_COMMON, additive, inkHullMaterial, shared, toonMaterial } from '../style/toon';

const VIEW = 270;
export const TURBO = 30; // extra metres per second
const ROCKET_SPEED = 165;
const WARNING = 1.6;
const BOX_REACH = 3.6;

const RACERS: { name: string; colour: string; pace: number; skin: DroneSkin }[] = [
  { name: 'Zoef', colour: '#7CFF4A', pace: 64, skin: { hull: '#1F4A24', hullLight: '#6FD84A', accent: '#F4FFD0', rim: '#7CFF4A', flame: '#7CFF4A' } },
  { name: 'Vonk', colour: '#FF4A3A', pace: 62.5, skin: { hull: '#5A1218', hullLight: '#F04438', accent: '#FFD23C', rim: '#FF4A3A', flame: '#FF4A3A' } },
  { name: 'Pixel', colour: '#B06CFF', pace: 61, skin: { hull: '#34186A', hullLight: '#9A5CF0', accent: '#FFFFFF', rim: '#B06CFF', flame: '#B06CFF' } },
  { name: 'Rakker', colour: '#FFD23C', pace: 59.5, skin: { hull: '#6A4A0C', hullLight: '#F4C42E', accent: '#2A1C10', rim: '#FFD23C', flame: '#FFD23C' } },
  { name: 'Bolle', colour: '#5AA8FF', pace: 58, skin: { hull: '#16305E', hullLight: '#4A90F0', accent: '#FFFFFF', rim: '#5AA8FF', flame: '#5AA8FF' } },
];

export interface Rival {
  name: string;
  colour: string;
  metres: number;
  group: Group;
  pace: number;
  speed: number;
  turbo: number;
  spin: number;
  plan: number;
  turn: number;
  to: { x: number; y: number };
}
interface Rocket {
  group: Group;
  active: boolean;
  metres: number;
  /** null when it is after the player. */
  target: Rival | null;
  mine: boolean;
}
type Spot = { at: number; kind: 'hoop' | 'boxes' | 'barrels'; x: number; y: number };

export type RaceEvent =
  | { kind: 'item'; item: Pickup }
  | { kind: 'bump'; side: number }
  | { kind: 'warning' | 'hit' | 'dodged' | 'blocked' | 'finish' }
  | { kind: 'boom'; at: Vector3; name: string; mine: boolean }
  | { kind: 'lap'; lap: number };

function solid(b: GeoBuilder) {
  const g = b.build(true);
  const group = new Group();
  group.add(new Mesh(g, toonMaterial({ gloss: 0.6, hero: true })), new Mesh(g, inkHullMaterial(1.2)));
  return group;
}

function itemBox() {
  const b = new GeoBuilder();
  b.paint('#7A2BE0').box(0, 0, 0, 2.7, 2.7, 2.7);
  b.paint(PALETTE.cyan, 1.4, KIND.emissive);
  for (const x of [-1.35, 1.35]) for (const y of [-1.35, 1.35]) {
    b.box(x, y, 0, 0.26, 0.26, 2.96);
    b.box(x, 0, y, 0.26, 2.96, 0.26);
    b.box(0, x, y, 2.96, 0.26, 0.26);
  }
  // a question mark on every side
  b.paint('#fff2a8', 1.7, KIND.emissive);
  for (let i = 0; i < 4; i++) {
    b.with(new Matrix4().makeRotationY((i * Math.PI) / 2), () => {
      for (const [x, y, w, h] of [[0, 0.8, 0.9, 0.26], [0.45, 0.5, 0.26, 0.6], [0.14, 0.2, 0.62, 0.26], [0, -0.1, 0.26, 0.5], [0, -0.75, 0.28, 0.28]]) b.box(x, y, 1.38, w, h, 0.06);
    });
  }
  return solid(b);
}

function rocketModel() {
  const b = new GeoBuilder();
  b.with(new Matrix4().makeRotationX(-Math.PI / 2), () => {
    b.lathe([[0, -1.2], [0.42, -1.2], [0.5, 0.6], [0, 1.7]], 12, (r) => b.paint(r === 2 ? '#ff3a3a' : '#e8e4f0'));
  });
  for (let i = 0; i < 4; i++) b.with(new Matrix4().makeRotationZ((i * Math.PI) / 2), () => b.paint('#ff3a3a').box(0.65, 0, 0.9, 0.7, 0.1, 0.7));
  const g = solid(b);
  const f = flame(flameMaterial('#ff8a2a', 1.4), 0.4, 4);
  f.position.z = 1.2;
  g.add(f);
  return g;
}

/** Glass ball around the drone while the shield is on. */
function bubble() {
  const m = new ShaderMaterial({
    ...additive,
    side: DoubleSide,
    uniforms: { ...shared, uColor: { value: col(PALETTE.cyan) } },
    vertexShader: `varying vec3 vN, vV; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform vec3 uColor; varying vec3 vN, vV;
      void main() {
        float rim = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        gl_FragColor = vec4(uColor * 1.3, 0.05 + step(0.72, rim) * 0.3 + pow(rim, 3.0) * 0.45);
      }`,
  });
  return new Mesh(new SphereGeometry(3.5, 24, 16), m);
}

/** Everything that makes a race: the other drones, the course with its boxes, and what comes out of them. */
export class Race {
  readonly group = new Group();
  readonly rivals: Rival[];
  /** What the player holds. */
  item: Pickup | null = null;
  turbo = 0;
  shield = 0;
  /** Seconds to the start; negative during the race. */
  countdown = 0;
  place = 6;
  finished = false;
  private boxes: { group: Group; active: boolean; at: number }[] = [];
  private rockets: Rocket[] = [];
  private ball = bubble();
  private course: Spot[] = [];
  private next = 0;
  private gate = 0;
  private lap = 1;
  private chase = 0; // counts down to the moment a rocket after the player is fired
  private rest = 0; // time without rockets after the player
  private touch = 0;
  private pace = 1;
  private extra = 0;

  constructor(private field: TargetField) {
    this.rivals = RACERS.map((r) => {
      const { group } = createDrone(r.skin, { hero: true, ink: 1.2, jets: true });
      this.group.add(group);
      return { name: r.name, colour: r.colour, pace: r.pace, group, metres: 0, speed: 0, turbo: 0, spin: 0, plan: 0, turn: 0, to: { x: 0, y: 0 } };
    });
    const box = itemBox();
    for (let i = 0; i < 9; i++) {
      const group = box.clone();
      this.group.add(group);
      this.boxes.push({ group, active: false, at: 0 });
    }
    const rocket = rocketModel();
    for (let i = 0; i < 5; i++) {
      const group = rocket.clone();
      this.group.add(group);
      this.rockets.push({ group, active: false, metres: 0, target: null, mine: false });
    }
    this.group.add(this.ball);
    this.clear();
  }

  clear() {
    this.group.visible = false;
    this.item = null;
    this.turbo = this.shield = this.chase = this.touch = 0;
    for (const o of [...this.boxes, ...this.rockets]) o.active = o.group.visible = false;
    this.ball.visible = false;
  }

  /** `edge` is how many metres per second the player's upgrades add; the others get about as much, which is still less than hoops and good timing give. */
  start(track: Track, index: number, edge: number) {
    this.clear();
    this.group.visible = true;
    this.finished = false;
    this.countdown = 3.5;
    this.next = this.gate = 0;
    this.lap = 1;
    this.rest = 14;
    this.pace = track.pace;
    this.extra = edge * 1.1;
    // the same course every time, so it can be learned
    const r = rng(index * 77 + 11);
    const lap: Spot[] = [];
    const kinds: Spot['kind'][] = ['hoop', 'boxes', 'barrels'];
    for (let at = 150, i = 0; at < LAP - 60; at += 72, i++) lap.push({ at, kind: kinds[i % 3], x: (r() - 0.5) * 15, y: -1 + r() * 7 });
    this.course = Array.from({ length: LAPS }, (_, n) => lap.map((s) => ({ ...s, at: s.at + n * LAP }))).flat();
    this.rivals.forEach((q, i) => {
      q.metres = 9 + (4 - i) * 6;
      q.speed = q.turbo = q.spin = q.turn = 0;
      q.plan = 7 + Math.random() * 6;
      q.to = { x: i % 2 ? 7 : -7, y: 1 + (i % 3) * 1.6 };
      q.group.position.set(q.to.x, q.to.y, -q.metres);
      q.group.rotation.set(0, 0, 0);
      q.group.visible = true;
    });
    this.place = 6;
  }

  /** Everyone in the order of the race. */
  standings(player: number) {
    return [...this.rivals.map((r) => ({ name: r.name, metres: r.metres })), { name: 'Jij', metres: player }].sort((a, b) => b.metres - a.metres).map((r) => r.name);
  }

  private pick(): Pickup {
    const r = Math.random();
    if (this.place === 1) return r < 0.55 ? 'shield' : 'turbo';
    if (this.place >= 4 && r < 0.25) return 'bolt';
    return r < 0.55 ? 'rocket' : r < 0.85 ? 'turbo' : 'shield';
  }

  /** Uses what the player holds and says what it was. */
  use(player: Vector3, metres: number): Pickup | null {
    const item = this.item;
    if (!item || this.countdown > 0 || this.finished) return null;
    if (item === 'rocket') {
      const ahead = this.rivals.filter((r) => r.metres > metres).sort((a, b) => a.metres - b.metres)[0];
      if (!ahead) return null; // nobody to hit, so keep it
      this.fire(player.x, player.y, metres + 3, ahead, true);
    }
    if (item === 'turbo') this.turbo = 2.2;
    if (item === 'shield') this.shield = 9;
    if (item === 'bolt') for (const r of this.rivals) if (r.metres > metres) r.spin = 2.4;
    this.item = null;
    return item;
  }

  private fire(x: number, y: number, metres: number, target: Rival | null, mine = false) {
    const m = this.rockets.find((q) => !q.active);
    if (!m) return;
    m.active = true;
    m.metres = metres;
    m.target = target;
    m.mine = mine;
    m.group.position.set(x, y, 0);
  }

  update(dt: number, time: number, metres: number, player: Vector3, dodging: boolean): RaceEvent[] {
    const events: RaceEvent[] = [];
    this.countdown -= dt;
    this.turbo = Math.max(0, this.turbo - dt);
    this.shield = Math.max(0, this.shield - dt);
    this.touch -= dt;
    this.ball.visible = this.shield > 2 || (this.shield > 0 && this.shield % 0.4 < 0.25);
    this.ball.position.copy(player);

    this.build(metres);
    for (const b of this.boxes) {
      if (!b.active) continue;
      const p = b.group.position;
      const before = p.z;
      p.z = metres - b.at;
      b.group.rotation.set(0.3, time * 1.8, 0);
      if (before < 1 && p.z > -1.5 && Math.hypot(p.x - player.x, p.y - player.y) < BOX_REACH && !this.finished) {
        b.active = false;
        events.push({ kind: 'item', item: (this.item ??= this.pick()) });
      }
      if (p.z > 8) b.active = false;
      b.group.visible = b.active;
    }

    if (this.countdown > 0) {
      for (const r of this.rivals) r.group.position.y = r.to.y + Math.sin(time * 2 + r.pace) * 0.2;
    } else {
      this.fly(dt, metres, player, events);
      this.rivalPlans(dt, metres);
      this.flyRockets(dt, metres, player, dodging, events);
    }
    if (!this.finished) {
      this.place = 1 + this.rivals.filter((r) => r.metres > metres).length;
      const lap = Math.floor(metres / LAP) + 1;
      if (lap > this.lap) {
        this.lap = lap;
        if (lap > LAPS) {
          this.finished = true;
          events.push({ kind: 'finish' });
        } else events.push({ kind: 'lap', lap });
      }
    }
    return events;
  }

  /** Puts the next part of the course in view. */
  private build(metres: number) {
    const line = (this.gate + 1) * LAP;
    if (this.gate < LAPS && line - metres < VIEW) {
      this.field.putHoop(0, 2.7, metres - line, 2.3);
      this.gate++;
    }
    const s = this.course[this.next];
    if (!s || s.at - metres > VIEW) return;
    this.next++;
    const z = metres - s.at;
    if (s.kind === 'hoop') this.field.putHoop(s.x, s.y, z);
    else if (s.kind === 'barrels') {
      this.field.put('barrel', s.x, s.y, z);
      this.field.put('barrel', s.x > 0 ? s.x - 9 : s.x + 9, 5 - s.y * 0.6, z - 12);
    } else {
      for (const x of [-7, 0, 7]) {
        const b = this.boxes.find((q) => !q.active);
        if (!b) return;
        b.active = true;
        b.at = s.at;
        b.group.position.set(x, s.y, z);
      }
    }
  }

  private fly(dt: number, metres: number, player: Vector3, events: RaceEvent[]) {
    for (const r of this.rivals) {
      const gap = r.metres - metres;
      // whoever leads slows down a little and whoever is behind speeds up, so it stays a race
      const pull = 1 - MathUtils.clamp(gap / 900, -0.26, 0.17);
      const goal = r.spin > 0 ? 18 : (r.pace * this.pace + this.extra) * pull + (r.turbo > 0 ? TURBO : 0);
      r.speed = MathUtils.damp(r.speed, goal, r.spin > 0 ? 5 : 1.8, dt);
      r.metres += r.speed * dt;
      r.turbo -= dt;
      r.spin -= dt;
      r.turn -= dt;
      if (r.turn <= 0) {
        r.turn = 1.5 + Math.random() * 2.5;
        r.to = { x: (Math.random() - 0.5) * 18, y: -2 + Math.random() * 9 };
      }
      const p = r.group.position;
      const near = Math.abs(gap) < 9;
      // they fly around the player rather than through
      if (near && Math.abs(r.to.x - player.x) < 5) r.to.x = player.x + (p.x > player.x ? 6 : -6);
      const before = p.x;
      p.x = MathUtils.damp(p.x, MathUtils.clamp(r.to.x, -11, 11), 1.4, dt);
      p.y = MathUtils.damp(p.y, r.to.y, 1.4, dt);
      p.z = -gap;
      const lean = dt ? (p.x - before) / dt : 0;
      r.group.rotation.set(r.spin > 0 ? 0.2 : -0.05, r.spin > 0 ? r.spin * 9 : 0, -lean * 0.05);
      r.group.visible = p.z > -VIEW && p.z < 6;
      if (this.touch <= 0 && !this.finished && Math.abs(gap) < 3.5 && Math.hypot(p.x - player.x, p.y - player.y) < 3.2) {
        const side = Math.sign(player.x - p.x) || 1;
        this.touch = 0.7;
        p.x -= side * 1.2;
        r.to.x = p.x - side * 5;
        events.push({ kind: 'bump', side });
      }
    }
  }

  private rivalPlans(dt: number, metres: number) {
    this.rest -= dt;
    for (const r of this.rivals) {
      r.plan -= dt;
      if (r.plan > 0 || r.spin > 0) continue;
      r.plan = 8 + Math.random() * 7;
      const pick = Math.random();
      const gap = r.metres - metres;
      if (pick < 0.4) {
        const others = this.rivals.filter((q) => q.metres > r.metres).sort((a, b) => a.metres - b.metres);
        const playerNext = gap < 0 && !(others[0]?.metres < metres);
        if (!playerNext && others[0]) this.fire(r.group.position.x, r.group.position.y, r.metres + 3, others[0]);
        else if (playerNext && this.rest <= 0 && !this.finished) {
          this.chase = WARNING;
          this.rest = 12;
        }
      } else if (pick < 0.6 && gap > 25 && gap < 200) {
        this.field.put('barrel', r.group.position.x, r.group.position.y, -gap + 4);
      } else r.turbo = 1.8;
    }
  }

  private flyRockets(dt: number, metres: number, player: Vector3, dodging: boolean, events: RaceEvent[]) {
    if (this.chase > 0) {
      if (this.chase === WARNING) events.push({ kind: 'warning' });
      this.chase -= dt;
      if (this.chase <= 0) this.fire(player.x * 0.5, player.y + 3, metres - 40, null);
    }
    for (const m of this.rockets) {
      if (!m.active) continue;
      const p = m.group.position;
      const goal = m.target ? m.target.group.position : player;
      m.metres += ROCKET_SPEED * dt;
      p.x = MathUtils.damp(p.x, goal.x, 5, dt);
      p.y = MathUtils.damp(p.y, goal.y, 5, dt);
      p.z = metres - m.metres;
      if (m.metres >= (m.target?.metres ?? metres) - 1) {
        m.active = false;
        if (m.target) {
          m.target.spin = 1.8;
          events.push({ kind: 'boom', at: goal.clone(), name: m.target.name, mine: m.mine });
        } else if (this.shield > 0) {
          this.shield = 0;
          events.push({ kind: 'blocked' });
        } else events.push({ kind: dodging ? 'dodged' : 'hit' });
      }
      m.group.visible = m.active && p.z < 9 && p.z > -VIEW;
    }
  }
}
