import { MathUtils, Vector3 } from 'three';
import { DroneController } from './engine/DroneController';
import { SpeedStreaks } from './engine/Effects';
import { Mode, SaveSystem } from './engine/SaveSystem';
import { SceneManager } from './engine/SceneManager';
import { TargetField, VALUE } from './engine/TargetField';
import { WeaponSystem } from './engine/WeaponSystem';
import { WorldGenerator } from './engine/WorldGenerator';
import { Input } from './game/Input';
import { renderStyleShot } from './styleShot';
import { PALETTE } from './style/palette';
import { shared } from './style/toon';
import { HudController, State, money } from './ui/HudController';

const CRUISE = 64; // metres per second
const BOOST = 46;
const SURGE = 26;
const RUN_TIME = 60;
/** Hoops buy less and less time, so even a perfect run ends. */
const hoopTime = (elapsed: number) => Math.max(0.5, 2.5 - elapsed / 45);
const COMBO_TIME = 4.5;
const MULTS = [1, 2, 4, 8];

const stage = document.getElementById('stage')!;
const sm = new SceneManager(stage);
const world = new WorldGenerator();
const streaks = new SpeedStreaks();
sm.scene.add(world.group, streaks.mesh);

const shot = new URLSearchParams(location.search).get('shot');
if (shot === 'a' || shot === 'chase') {
  document.body.dataset.state = 'shot';
  renderStyleShot(sm, world, streaks, shot);
  document.body.dataset.ready = '1';
} else {
  startGame();
}

function startGame() {
  const field = new TargetField();
  const weapons = new WeaponSystem(field);
  const pilot = new DroneController();
  const input = new Input(stage);
  const save = new SaveSystem();
  sm.scene.add(field.group, weapons.group, pilot.drone.group);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let state: State = 'menu';
  let clock = 0; // world time, slows down in focus
  let thrust = 0;
  let surge = 0;
  let slow = 1;
  const newRun = (mode: Mode) => ({
    mode, cash: 0, time: RUN_TIME, elapsed: 0, shields: 3, level: 0, combo: 0, sinceHoop: 99, sinceCrash: 99,
    boost: 1, focus: 1, boostLocked: false, focusLocked: false, targets: 0, hoops: 0, stunts: 0,
  });
  let run = newRun('time');

  const go = (next: State) => {
    state = next;
    input.active = next === 'playing';
    input.reset();
    hud.show(next);
  };
  const hud = new HudController({
    play: (mode) => {
      run = newRun(mode);
      field.clear();
      weapons.clear();
      pilot.reset();
      surge = 0;
      go('playing');
    },
    resume: () => go('playing'),
    menu: () => {
      field.clear();
      weapons.clear();
      pilot.reset();
      go('menu');
    },
  });
  go('menu');
  addEventListener('blur', () => state === 'playing' && go('paused'));

  const endRun = (title: string) => {
    const record = save.bank(run.mode, run.cash);
    hud.result({ title, cash: run.cash, record, bank: save.data.cash, targets: run.targets, hoops: run.hoops, stunts: run.stunts });
    go('over');
  };

  const raiseCombo = () => {
    run.level = Math.min(run.level + 1, MULTS.length - 1);
    run.combo = 1;
  };

  const at = new Vector3();

  /** Drains a meter while used; once empty it has to recover a little before it works again. */
  const meter = (value: number, wanted: boolean, locked: boolean, drain: number, refill: number, dt: number): [number, boolean, boolean] => {
    const on = wanted && !locked && value > 0;
    const next = MathUtils.clamp(value + (on ? -drain : refill) * dt, 0, 1);
    return [next, on, next <= 0 || (locked && next < 0.25)];
  };

  function play(real: number) {
    for (const a of input.take()) {
      if (a === 'pause') return go('paused');
      if (a === 'flip') pilot.startStunt('flip', input.y < 0 ? -1 : 1);
      else pilot.startStunt('roll', a === 'rollLeft' ? -1 : 1);
    }
    let boosting: boolean;
    let focusing: boolean;
    [run.boost, boosting, run.boostLocked] = meter(run.boost, input.boost, run.boostLocked, 0.3, 0.16, real);
    [run.focus, focusing, run.focusLocked] = meter(run.focus, input.focus, run.focusLocked, 0.42, 0.11, real);
    slow = MathUtils.damp(slow, focusing ? 0.4 : 1, 12, real);
    const dt = real * slow;
    clock += dt;

    surge = Math.max(0, surge - dt * 0.55);
    run.sinceCrash += dt;
    thrust = MathUtils.damp(thrust, Math.min(1.25, (boosting ? 1 : 0) + surge * 0.6), 5, dt);
    const stumble = run.sinceCrash < 0.9 ? 0.55 : 1;
    const speed = (CRUISE + thrust * BOOST + surge * SURGE * 0.4) * stumble;
    const metres = speed * dt;

    pilot.update(dt, input, thrust, clock);
    const events = field.update(dt, metres, clock, pilot.position, run.mode === 'endless' || run.time > 2);

    run.sinceHoop += dt;
    if (events.hoops) {
      run.hoops++;
      run.sinceHoop = 0;
      surge = 1;
      raiseCombo();
      const mult = MULTS[run.level];
      run.cash += 50 * mult;
      const bonus = hoopTime(run.elapsed);
      if (run.mode === 'time') run.time += bonus;
      hud.popup(run.mode === 'time' ? `Hoop! +${bonus.toFixed(1)}s` : 'Hoop!', PALETTE.cyan, at.copy(pilot.position).setY(pilot.position.y + 2.6), sm.camera);
      pilot.kick(0.15);
    }
    if (events.crash && run.sinceCrash > 1.2) {
      weapons.destroy(events.crash);
      pilot.hit();
      run.sinceCrash = 0;
      run.level = run.combo = 0;
      surge = 0;
      if (run.mode === 'endless') run.shields--;
      hud.popup(run.mode === 'endless' ? 'Shield lost' : 'Combo lost', PALETTE.orange, at.copy(pilot.position).setY(pilot.position.y + 2.6), sm.camera);
    }

    sm.camera.updateMatrixWorld();
    weapons.aim(sm.camera, input.aim.x, input.aim.y);
    if (input.fire && weapons.fire(pilot.position)) hud.recoil();
    for (const { target, chained } of weapons.update(dt, metres)) {
      run.targets++;
      const stunt = pilot.sinceStunt < 1 || run.sinceHoop < 1.6;
      if (stunt) {
        raiseCombo();
        run.stunts++;
      } else if (run.level > 0) run.combo = Math.min(1, run.combo + 0.35);
      const cash = VALUE[target.kind] * MULTS[run.level];
      run.cash += cash;
      hud.hitmark();
      const label = stunt ? `Stunt x${MULTS[run.level]}  ${money(cash)}` : chained ? `Chain ${money(cash)}` : money(cash);
      hud.popup(label, stunt ? PALETTE.magenta : target.kind === 'gold' ? '#ffb52e' : PALETTE.cyan, target.group.position, sm.camera);
      pilot.kick(target.kind === 'barrel' ? 0.75 : 0.16);
    }
    if (run.combo > 0) {
      run.combo -= dt / COMBO_TIME;
      if (run.combo <= 0) run.combo = run.level = 0;
    }
    run.elapsed += dt;
    if (run.mode === 'time') run.time -= dt;

    pilot.updateCamera(sm.camera, real, thrust, clock, calm);
    move(metres, 0.75 + thrust * 0.5, calm ? 0 : 0.07 + thrust * 0.07);
    hud.update(
      {
        cash: run.cash, best: save.data.best[run.mode], mode: run.mode, time: run.time, shields: run.shields, mult: MULTS[run.level],
        combo: Math.max(0, run.combo), speed: speed * 3.6, boost: run.boost, focus: run.focus, aim: input.aim, locked: !!weapons.locked,
      },
      real,
    );
    if (run.mode === 'time' ? run.time <= 0 : run.shields <= 0) endRun(run.mode === 'time' ? 'Time up' : 'Drone down');
  }

  function move(metres: number, streakPower: number, blur: number) {
    shared.uTime.value = clock;
    world.advance(metres);
    streaks.update(metres, streakPower);
    sm.focusBlur(blur);
  }

  /** The city keeps flowing behind the menus, with the drone parked in view on the right. */
  function idle(real: number) {
    if (state === 'paused') return;
    clock += real;
    const metres = (calm ? 14 : 46) * real;
    if (state === 'over') weapons.update(real, metres);
    pilot.drone.group.position.set(4.6, 0.7 + Math.sin(clock * 1.2) * 0.35, -3.5);
    pilot.drone.group.rotation.set(0.24, -0.62 + Math.sin(clock * 0.5) * 0.12, Math.sin(clock * 0.8) * 0.1, 'YXZ');
    const { camera } = sm;
    camera.fov = 58;
    camera.position.set(calm ? 0 : Math.sin(clock * 0.23) * 1.2, 2.6, 7);
    camera.up.set(0.05, 1, 0).normalize();
    camera.lookAt(0.6, 1.8, -20);
    camera.updateProjectionMatrix();
    move(metres, 0.6, calm ? 0 : 0.05);
  }

  const step = (real: number) => (state === 'playing' ? play(real) : idle(real));
  let last = performance.now();
  sm.renderer.setAnimationLoop((now) => {
    const ms = now - last;
    last = now;
    step(Math.min(ms / 1000, 0.05));
    sm.render();
    sm.watchFrameTime(ms);
  });

  if (import.meta.env.DEV) {
    // lets tests fast-forward without rendering
    Object.assign(window, {
      __game: { step, field, weapons, pilot, input, save, camera: sm.camera, get run() { return run; }, get state() { return state; }, stop: () => sm.renderer.setAnimationLoop(null), render: () => sm.render(), go },
    });
  }
}
