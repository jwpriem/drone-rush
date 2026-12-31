import { Material, MathUtils, Mesh, PerspectiveCamera, Vector3 } from 'three';
import type { Skin } from '../game/shop';
import { SKINS, createDrone } from '../models/drone';

type Stunt = { axis: 'roll' | 'flip'; dir: number; t: number };

const LIMIT = { x: 11, yMin: -5.5, yMax: 11 };
const STUNT_TIME = 0.6;
const damp = MathUtils.damp;

/** Arcade flight: direct control, automatic levelling, stunts on top of the normal attitude. */
export class DroneController {
  drone = this.build('start');
  private skin: Skin = 'start';
  readonly velocity = new Vector3();
  /** Seconds since the last stunt ended; 0 while one is running. */
  sinceStunt = 99;
  private stunt: Stunt | null = null;
  private bank = 0;
  private pitch = 0;
  private shake = 0;
  private wobble = 0;
  private fov = 66;
  private look = new Vector3(0, 0, -30);
  /** Where the finger wants the drone to be; null while the keyboard steers. */
  private goal: { x: number; y: number } | null = null;

  private build(skin: Skin) {
    return createDrone(SKINS[skin], { hero: true, ink: 1.5, jets: true });
  }

  /** Swaps the drone for one in another colour, in the same place. */
  wear(skin: Skin) {
    if (skin === this.skin) return;
    this.skin = skin;
    const old = this.drone.group;
    this.drone = this.build(skin);
    this.drone.group.position.copy(old.position);
    this.drone.group.rotation.copy(old.rotation);
    old.parent?.add(this.drone.group);
    old.removeFromParent();
    old.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      (o.material as Material).dispose();
    });
  }

  get position() {
    return this.drone.group.position;
  }

  reset() {
    this.position.set(0, 0, 0);
    this.velocity.set(0, 0, 0);
    this.stunt = null;
    this.goal = null;
    this.sinceStunt = 99;
    this.shake = this.wobble = this.bank = this.pitch = 0;
  }

  /** Turns keys or a dragging finger into one steering direction. */
  steer(keys: { x: number; y: number }, drag: { x: number; y: number }) {
    if (keys.x || keys.y) this.goal = null;
    else if (drag.x || drag.y) {
      this.goal ??= { x: this.position.x, y: this.position.y };
      this.goal.x = MathUtils.clamp(this.goal.x + drag.x * 38, -LIMIT.x, LIMIT.x);
      this.goal.y = MathUtils.clamp(this.goal.y + drag.y * 38, LIMIT.yMin, LIMIT.yMax);
    }
    if (!this.goal) return keys;
    const toward = (d: number) => MathUtils.clamp(d * 0.4, -1.4, 1.4);
    return { x: toward(this.goal.x - this.position.x), y: toward(this.goal.y - this.position.y) };
  }

  /** One stunt button: roll the way you steer, otherwise flip. */
  stuntNow(dirX: number) {
    return Math.abs(dirX) > 0.25 ? this.startStunt('roll', Math.sign(dirX)) : this.startStunt('flip', 1);
  }

  startStunt(axis: Stunt['axis'], dir: number) {
    if (this.stunt) return false;
    this.stunt = { axis, dir, t: 0 };
    if (axis === 'roll') this.velocity.x += dir * 8;
    return true;
  }

  kick(amount: number) {
    this.shake = Math.min(1.2, this.shake + amount);
  }
  /** Knocks the drone about after a collision. */
  hit() {
    this.wobble = 1;
    this.kick(0.8);
  }

  update(dt: number, steer: { x: number; y: number }, thrust: number, time: number) {
    const v = this.velocity;
    v.x = damp(v.x, steer.x * 23, 6.5, dt);
    v.y = damp(v.y, steer.y * 18, 6.5, dt);
    const p = this.position;
    p.x = MathUtils.clamp(p.x + v.x * dt, -LIMIT.x, LIMIT.x);
    p.y = MathUtils.clamp(p.y + v.y * dt, LIMIT.yMin, LIMIT.yMax);
    if (Math.abs(p.x) === LIMIT.x) v.x *= 0.5;

    this.bank = damp(this.bank, -v.x * 0.032, 9, dt);
    this.pitch = damp(this.pitch, v.y * 0.022 - thrust * 0.07, 8, dt);
    this.wobble = damp(this.wobble, 0, 3.5, dt);

    let roll = 0;
    let flip = 0;
    this.sinceStunt += dt;
    if (this.stunt) {
      this.stunt.t += dt / STUNT_TIME;
      const k = Math.min(this.stunt.t, 1);
      const turn = k * k * (3 - 2 * k) * Math.PI * 2 * this.stunt.dir;
      if (this.stunt.axis === 'roll') roll = -turn;
      else flip = turn;
      this.sinceStunt = 0;
      if (k === 1) this.stunt = null;
    }
    const hover = Math.sin(time * 2.1) * 0.03;
    this.drone.group.rotation.set(
      this.pitch + flip + Math.sin(time * 27) * this.wobble * 0.25,
      -v.x * 0.012,
      this.bank + roll + hover + Math.sin(time * 31) * this.wobble * 0.4,
      'YXZ',
    );
    for (const f of this.drone.flames) f.scale.set(1 + thrust * 0.35, 1 + thrust * 0.35, 0.8 + thrust * 0.7 + Math.sin(time * 40) * 0.05);
    this.shake = damp(this.shake, 0, 5, dt);
  }

  /** Follow camera. Uses real time so it stays smooth in slow motion. */
  updateCamera(camera: PerspectiveCamera, dt: number, thrust: number, time: number, calm: boolean) {
    const p = this.position;
    this.fov = damp(this.fov, 64 + thrust * (calm ? 4 : 15), 4, dt);
    camera.fov = this.fov;
    const s = calm ? 0 : this.shake;
    camera.position.set(
      damp(camera.position.x, p.x * 0.74, 9, dt) + Math.sin(time * 71) * s * 0.28,
      damp(camera.position.y, p.y * 0.76 + 3.7, 9, dt) + Math.sin(time * 83 + 1) * s * 0.28,
      10.2 - thrust * 0.9,
    );
    this.look.set(p.x * 0.62, p.y * 0.66 + 1.4, -30);
    camera.up.set(calm ? 0 : this.bank * -0.12, 1, 0).normalize();
    camera.lookAt(this.look);
    camera.updateProjectionMatrix();
  }
}
