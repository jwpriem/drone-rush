import { MathUtils, Vector3 } from 'three';
import { Boss } from './engine/Boss';
import { DroneController } from './engine/DroneController';
import { Rain, SpeedStreaks } from './engine/Effects';
import { Mode, SaveSystem } from './engine/SaveSystem';
import { SceneManager } from './engine/SceneManager';
import { SoundManager } from './engine/SoundManager';
import { TargetField, VALUE } from './engine/TargetField';
import { WeaponSystem } from './engine/WeaponSystem';
import { WorldGenerator } from './engine/WorldGenerator';
import { Input } from './game/Input';
import { BossName, FREE, LEVELS, Level } from './game/levels';
import { gear } from './game/shop';
import { renderStyleShot } from './styleShot';
import { PALETTE } from './style/palette';
import { setTheme } from './style/themes';
import { shared } from './style/toon';
import { HudController, State, decimal, money } from './ui/HudController';

const SURGE = 18;
const BOOST_REFILL = 0.16; // per second
const BOOST_READY = 0.3; // how full the meter must be for a new boost
const RUN_TIME = 60;
/** Hoops buy less and less time, so even a perfect run ends. */
const hoopTime = (elapsed: number) => Math.max(0.5, 2.5 - elapsed / 45);
const COMBO_TIME = 4.5;
const MULTS = [1, 2, 4, 8];

const stage = document.getElementById('stage')!;
const sm = new SceneManager(stage);
const world = new WorldGenerator();
const streaks = new SpeedStreaks();
const rain = new Rain();
sm.scene.add(world.group, streaks.mesh, rain.mesh);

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
  const sound = new SoundManager();
  const bosses: Partial<Record<BossName, Boss>> = {};
  /** Built when first needed, which is well before it appears. */
  const bossFor = (name: BossName) => {
    const made = bosses[name];
    if (made) return made;
    const b = new Boss(field, name);
    sm.scene.add(b.group);
    return (bosses[name] = b);
  };
  let boss = bossFor('storm');
  sm.scene.add(field.group, weapons.group, pilot.drone.group);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let state: State = 'menu';
  let clock = 0;
  let thrust = 0;
  let surge = 0;
  let lightning = 8;
  const newRun = (mode: Mode, stage = 0) => ({
    mode, stage, metres: 0, finish: false, outro: 0, cash: 0, time: RUN_TIME, elapsed: 0, shields: 3, level: 0, combo: 0, sinceHoop: 99, sinceCrash: 99,
    boost: 1, boosting: false, targets: 0, hoops: 0, stunts: 0,
  });
  let run = newRun('time');
  /** The level being played, or null in the other modes. */
  const level = (): Level | null => (run.mode === 'levels' ? LEVELS[run.stage] : null);

  const dress = (l: Level | null) => {
    world.show(setTheme(l?.theme ?? 'dusk'));
    rain.show(l?.theme === 'storm' ? 'rain' : l?.theme === 'volcano' ? 'embers' : null);
  };
  const clear = () => {
    field.clear();
    weapons.clear();
    boss.clear();
    pilot.reset();
  };
  const start = (mode: Mode, stage = 0) => {
    sound.unlock();
    run = newRun(mode, stage);
    weapons.gear = gear(save.data.upgrades);
    field.course = level() ?? FREE;
    clear();
    boss = bossFor(level()?.boss ?? 'storm');
    dress(level());
    surge = 0;
    go('playing');
  };

  const go = (next: State) => {
    state = next;
    input.active = next === 'playing';
    input.reset();
    hud.show(next);
    if (next !== 'playing') sound.hum(null);
  };
  const hud = new HudController({
    play: (mode) => (mode === 'levels' ? go('levels') : start(mode)),
    level: (index) => start('levels', index),
    again: () => {
      if (run.mode !== 'levels' || !run.outro) start(run.mode, run.stage);
      else if (run.stage + 1 < LEVELS.length) start('levels', run.stage + 1);
      else go('levels');
    },
    resume: () => {
      sound.unlock();
      go('playing');
    },
    mute: () => sound.toggle(),
    menu: () => {
      clear();
      dress(null);
      go('menu');
    },
    code: () => go('code'),
    shop: () => go('shop'),
    buy: (item) => {
      sound.unlock();
      const ok = save.buy(item);
      if (ok) sound.buy();
      return ok;
    },
  });
  hud.bindSave(save);
  hud.bindShop(save);
  hud.bindLevels(save);
  save.watch(() => pilot.wear(save.skin));
  pilot.wear(save.skin);
  hud.showMuted(sound.muted);
  addEventListener('blur', () => state === 'playing' && go('paused'));

  const endRun = (title: string) => {
    const won = run.outro > 0;
    const l = level();
    if (won && l) run.cash += l.bonus;
    const record = save.bank(run.mode, run.cash, won ? run.stage + 1 : 0);
    sound.finish(record || won);
    const next = won && run.stage + 1 < LEVELS.length;
    const news = !won ? (record ? 'Nieuw record! ' : '') : `Bonus ${money(l!.bonus)}. ${record && next ? `Level ${run.stage + 2} is open! ` : ''}`;
    hud.result({ title, news, again: next ? 'Volgend level' : won ? 'Kies een level' : 'Nog een keer', cash: run.cash, bank: save.data.cash, targets: run.targets, hoops: run.hoops, stunts: run.stunts });
    go('over');
  };

  const raiseCombo = () => {
    run.level = Math.min(run.level + 1, MULTS.length - 1);
    run.combo = 1;
  };

  const at = new Vector3();
  const above = () => at.copy(pilot.position).setY(pilot.position.y + 2.6);

  /** Takes a shield and the combo. A short pause follows in which nothing can hit the drone. */
  const hurt = () => {
    pilot.hit();
    sound.crash();
    run.sinceCrash = 0;
    run.level = run.combo = 0;
    surge = 0;
    const shielded = run.mode !== 'time';
    if (shielded) run.shields--;
    hud.popup(shielded ? 'Schild kwijt' : 'Combo kwijt', PALETTE.orange, above(), sm.camera);
  };

  const win = () => {
    run.outro = 0.01;
    hud.popup('Level gehaald!', '#ffb52e', above(), sm.camera);
  };

  /** Distance, finish, boss and weather of a level. */
  function follow(l: Level, dt: number, metres: number) {
    run.metres += metres;
    if (l.boss) {
      if (!run.finish && run.metres > l.length) {
        run.finish = true;
        run.shields = 3;
        const g = weapons.gear;
        boss.start((0.13 / g.cooldown) * (g.twin ? 2 : 1));
        sound.alarm();
        hud.popup('Eindbaas!', PALETTE.magenta, at.set(0, 5, -30), sm.camera);
      }
      const e = boss.update(dt, clock, pilot.position, pilot.sinceStunt === 0 || run.sinceCrash < 2 || run.outro > 0);
      if (e.threw) sound.ball();
      if (e.charging) sound.charge();
      if (e.zapped) sound.zap();
      if (e.wave) hud.popup('Mini-drones!', PALETTE.orange, at.copy(boss.position), sm.camera);
      if (e.cleared && run.shields < 3) {
        run.shields++;
        sound.hoop(2);
        hud.popup('Schild erbij!', PALETTE.cyan, above(), sm.camera);
      }
      if (e.hit) hurt();
      if (e.fell) win();
      if (boss.dead && Math.random() < dt * 9) {
        weapons.explode(at.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 6, 3).add(boss.position), 5 + Math.random() * 5);
        sound.explosion();
        pilot.kick(0.3);
      }
    } else {
      const left = l.length - run.metres;
      if (!run.finish && left < 270) {
        run.finish = true;
        field.putFinish(-left);
      }
      if (left <= 0 && !run.outro) win();
    }
    if (l.theme !== 'storm') return;
    // soft and rare, so it stays comfortable to look at
    shared.uLightning.value = Math.max(0, shared.uLightning.value - dt * 0.9);
    lightning -= dt;
    if (lightning > 0) return;
    lightning = 7 + Math.random() * 6;
    if (!calm) shared.uLightning.value = 0.45;
    sound.thunder();
  }

  function play(dt: number) {
    const steer = pilot.steer(input, input.takeDrag());
    for (const a of input.take()) {
      if (a === 'pause') return go('paused');
      if (a === 'boost') {
        if (run.boost >= BOOST_READY) run.boosting = true;
      } else if (pilot.stuntNow(steer.x)) sound.stunt();
    }
    // one tap uses up the whole meter, then it fills again
    run.boost = MathUtils.clamp(run.boost + (run.boosting ? -1 / weapons.gear.boostSeconds : BOOST_REFILL) * dt, 0, 1);
    if (run.boost === 0) run.boosting = false;
    clock += dt;

    surge = Math.max(0, surge - dt * 0.55);
    run.sinceCrash += dt;
    thrust = MathUtils.damp(thrust, Math.min(1.25, (run.boosting ? 1 : 0) + surge * 0.6), 5, dt);
    const stumble = run.sinceCrash < 0.9 ? 0.55 : 1;
    const l = level();
    const speed = ((l ?? FREE).cruise + thrust * weapons.gear.boostSpeed + surge * SURGE * 0.4) * stumble;
    const metres = speed * dt;

    pilot.update(dt, steer, thrust, clock);
    sound.hum(thrust, steer.x);
    const events = field.update(dt, metres, clock, pilot.position, l ? !run.finish && l.length - run.metres > (l.boss ? 200 : 330) : run.mode === 'endless' || run.time > 2);
    if (l) follow(l, dt, metres);

    run.sinceHoop += dt;
    if (events.hoops) {
      run.hoops++;
      run.sinceHoop = 0;
      surge = 1;
      raiseCombo();
      const mult = MULTS[run.level];
      run.cash += 50 * mult;
      sound.hoop(run.level);
      const bonus = hoopTime(run.elapsed);
      if (run.mode === 'time') run.time += bonus;
      hud.popup(run.mode === 'time' ? `Ring! +${decimal(bonus)} s` : 'Ring!', PALETTE.cyan, above(), sm.camera);
      pilot.kick(0.15);
    }
    if (events.crash && run.sinceCrash > 1.2 && !run.outro) {
      weapons.destroy(events.crash);
      hurt();
    }

    sm.camera.updateMatrixWorld();
    weapons.aim(pilot.position);
    if (input.fire && weapons.fire(pilot.position)) {
      hud.recoil();
      sound.laser();
    }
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
      sound.hit(target.kind, run.level);
      const label = stunt ? `Stunt x${MULTS[run.level]}  ${money(cash)}` : chained ? `Kettingreactie ${money(cash)}` : money(cash);
      hud.popup(label, stunt ? PALETTE.magenta : target.kind === 'gold' ? '#ffb52e' : PALETTE.cyan, target.group.position, sm.camera);
      pilot.kick(target.kind === 'barrel' ? 0.75 : 0.16);
    }
    if (weapons.dents) {
      boss.struck();
      hud.hitmark();
      sound.dent();
    }
    if (run.combo > 0) {
      run.combo -= dt / COMBO_TIME;
      if (run.combo <= 0) run.combo = run.level = 0;
    }
    run.elapsed += dt;
    if (run.mode === 'time') {
      const before = Math.ceil(run.time);
      run.time -= dt;
      if (before <= 5 && Math.ceil(run.time) < before && run.time > 0) sound.tick();
    }

    pilot.updateCamera(sm.camera, dt, thrust, clock, calm);
    move(metres, 0.75 + thrust * 0.5, calm ? 0 : 0.07 + thrust * 0.07);
    hud.update(
      {
        cash: run.cash, mode: run.mode,
        note: run.mode === 'levels' ? `Level ${run.stage + 1}` : `Record ${money(Math.max(save.data.best[run.mode], run.cash))}`,
        goal: !l ? null : boss.active ? { text: boss.task, left: boss.left, boss: true } : { text: l.boss ? 'Eindbaas' : 'Finish', left: Math.min(1, run.metres / l.length), boss: false },
        time: run.time, shields: run.shields, mult: MULTS[run.level],
        combo: Math.max(0, run.combo), speed: speed * 3.6, boost: run.boost, boostState: run.boosting ? 'on' : run.boost < BOOST_READY ? 'empty' : '', aim: at.copy(pilot.position).setZ(-45).project(sm.camera), locked: !!weapons.locked,
      },
      dt,
    );
    if (run.outro) {
      run.outro += dt;
      if (run.outro > (l?.boss ? 3.2 : 1.6)) endRun(l?.boss ? 'Eindbaas verslagen!' : 'Level gehaald!');
    } else if (run.mode === 'time' ? run.time <= 0 : run.shields <= 0) endRun(run.mode === 'time' ? 'Tijd is op' : 'Drone kapot');
  }

  function move(metres: number, streakPower: number, blur: number) {
    shared.uTime.value = clock;
    world.advance(metres);
    streaks.update(metres, streakPower);
    rain.update(metres);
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
  const run3d = () => {
    let last = performance.now();
    sm.renderer.setAnimationLoop((now) => {
      const ms = now - last;
      last = now;
      step(Math.min(ms / 1000, 0.05));
      sm.render();
      sm.watchFrameTime(ms);
    });
  };

  /** Shows the menu once its fonts and shaders are ready, then prepares what only appears during play. */
  async function open() {
    const fonts = ['400 20px "Russo One"', '600 20px Rajdhani', '700 20px Rajdhani'].map((f) => document.fonts.load(f));
    const ready = Promise.all([...fonts, sm.compile([world.group, streaks.mesh, pilot.drone.group]), sm.compileEffects()]);
    // whatever goes wrong or takes too long, the game still opens
    await Promise.race([ready.catch(() => {}), new Promise((r) => setTimeout(r, 8000))]);
    step(0);
    sm.render();
    go('menu');
    run3d();
    await sm.compile([field.group, weapons.group, boss.group, rain.mesh]);
    // the canyon and its boss, a piece at a time so the menu keeps moving
    for (const make of [() => world.prepare('canyon').group, () => bossFor('volcano').group]) {
      await new Promise((r) => setTimeout(r, 400));
      if (state !== 'playing') await sm.compile([make()]);
    }
    if (import.meta.env.PROD) void navigator.serviceWorker?.register('./sw.js').catch(() => {});
  }
  void open();

  if (import.meta.env.DEV) {
    // lets tests fast-forward without rendering
    Object.assign(window, {
      __game: { step, field, weapons, pilot, input, save, sound, get boss() { return boss; }, world, camera: sm.camera, get run() { return run; }, get state() { return state; }, stop: () => sm.renderer.setAnimationLoop(null), render: () => sm.render(), go },
    });
  }
}
