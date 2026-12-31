import { Group, MathUtils, Vector3 } from 'three';
import { SceneManager } from './engine/SceneManager';
import { SpeedStreaks, StuntHoop, impactBurst, laserBeam } from './engine/Effects';
import { WorldGenerator } from './engine/WorldGenerator';
import { SKINS, createDrone, createJet } from './models/drone';
import { PALETTE } from './style/palette';
import { shared } from './style/toon';

// Style proof: one scene, staged to match the centre picture of the moodboard.
// `?shot=a` or `?shot=chase` freezes time so screenshots can be compared.
type View = 'a' | 'chase';
const params = new URLSearchParams(location.search);
const shot = params.get('shot') as View | null;
let view: View = shot ?? 'a';

const sm = new SceneManager(document.body);
const world = new WorldGenerator();
const streaks = new SpeedStreaks();
sm.scene.add(world.group, streaks.mesh);

const hoop = new StuntHoop();
const player = createDrone(SKINS.player, { hero: true, ink: 1.5, jets: true });
const rivalInHoop = createDrone(SKINS.rival, { hero: true, ink: 1 });
const rivalAbove = createDrone(SKINS.rival, { hero: true, ink: 1 });
const jet = createJet();
sm.scene.add(hoop.group, player.group, rivalInHoop.group, rivalAbove.group, jet);

const fights = new Group();
sm.scene.add(fights);

const place = (g: Group, p: [number, number, number], r: [number, number, number], s = 1) => {
  g.position.set(...p);
  g.rotation.set(...r, 'YXZ');
  g.scale.setScalar(s);
};

function stage(v: View) {
  view = v;
  fights.clear();
  for (const f of player.flames) f.scale.setScalar(1);
  if (v === 'a') {
    place(hoop.group, [5.2, 2.6, -25], [0, -0.12, 0]);
    place(player.group, [-2.3, -0.9, -9.8], [0.32, -0.76, 0.0], 1);
    place(rivalInHoop.group, [5.0, 2.4, -26], [0.35, 0.5, 0.5], 0.85);
    place(rivalAbove.group, [-2.2, 6.0, -21], [0.2, -1.1, -1.0], 0.75);
    place(jet, [6.3, -2.9, -13.5], [0.32, 0.22, 0.12], 0.8);
    const muzzle: [number, number, number] = [5.8, -1.9, -15.5];
    fights.add(laserBeam(muzzle, [5.1, 2.0, -25.5], PALETTE.cyan, 0.12));
    fights.add(laserBeam([-1.6, 1.9, -20], [1.0, 2.4, -20.5], PALETTE.orange, 0.06));
    fights.add(laserBeam([1.8, -0.8, -20], [-0.6, -2.4, -14], PALETTE.orange, 0.05));
    burst([9.3, -0.7, -17], 1.8, PALETTE.orange, 3);
    burst(muzzle, 0.75, PALETTE.cyan, 5);
    burst([0.4, 0.1, -19], 0.8, PALETTE.orange, 8);
  } else {
    place(hoop.group, [2.5, 3.5, -46], [0, 0, 0]);
    place(player.group, [0, 0, 0], [0, 0, 0]);
    place(rivalInHoop.group, [2.5, 4, -56], [0.1, 2.9, 0.4], 1);
    place(rivalAbove.group, [-7, 7, -40], [0, 3.6, -0.5], 1);
    place(jet, [9, 1, -34], [0.1, 0.3, 0.5], 1);
    fights.add(laserBeam([-0.6, -0.42, -2.6], [-6.6, 6.4, -39], PALETTE.cyan, 0.06));
    fights.add(laserBeam([0.6, -0.42, -2.6], [-6.4, 6.6, -39], PALETTE.magenta, 0.06));
    burst([-6.6, 6.6, -38], 2.6, PALETTE.orange, 3);
  }
  document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
}
function burst(p: [number, number, number], size: number, hex: string, seed: number) {
  const b = impactBurst(size, hex, seed);
  b.position.set(...p);
  fights.add(b);
}

const mouse = { x: 0, y: 0 };
if (!shot) addEventListener('pointermove', (e) => {
  mouse.x = (e.clientX / innerWidth) * 2 - 1;
  mouse.y = (e.clientY / innerHeight) * 2 - 1;
});
document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => b.addEventListener('click', () => stage(b.dataset.view as View)));
document.body.classList.toggle('shot', !!shot);

const look = new Vector3();
const vanish = new Vector3();
const SPEED = 62;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

function frame(t: number, dt: number) {
  shared.uTime.value = t;
  world.advance(SPEED * dt);
  streaks.update(SPEED * dt, 1);
  const { camera, finish } = sm;
  const sway = shot || calm ? 0 : 1;
  const mx = mouse.x * 1.4;
  const my = mouse.y * 0.9;

  if (view === 'a') {
    camera.fov = 58;
    camera.position.set(mx, 1.9 - my, 0);
    look.set(0.7, 0.35, -12);
    camera.up.set(0.07, 1, 0).normalize();
    player.group.position.y = -0.9 + Math.sin(t * 1.7) * 0.12 * sway;
    player.group.rotation.z = 0 + Math.sin(t * 1.1) * 0.05 * sway;
  } else {
    camera.fov = 68;
    const bank = Math.sin(t * 0.8) * sway;
    player.group.position.set(bank * 2.2, 0.2 + Math.sin(t * 1.3) * 0.4 * sway, 0);
    player.group.rotation.set(-0.06, -Math.cos(t * 0.8) * 0.12 * sway - 0.08, -Math.cos(t * 0.8) * 0.4 * sway - 0.16, 'YXZ');
    camera.position.set(player.group.position.x * 0.6 + mx, 2.7 - my, 7.6);
    look.set(player.group.position.x * 0.5 + 0.6, 1.7, -14);
    camera.up.set(0.03, 1, 0).normalize();
    if (!shot) hoop.group.position.z = -90 + ((t * 26) % 96);
  }
  camera.lookAt(look);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();

  // the blur centre is where the street vanishes on screen
  vanish.set(camera.position.x, camera.position.y, camera.position.z - 500).project(camera);
  finish.uniforms.uCentre.value.set(MathUtils.clamp(vanish.x, -1, 1) * 0.5 + 0.5, MathUtils.clamp(vanish.y, -1, 1) * 0.5 + 0.5);
  finish.uniforms.uBlur.value = calm ? 0 : 0.1;
  finish.uniforms.uGrain.value = shot ? 0 : Math.floor(t * 12) % 60;
  sm.render();
}

stage(view);
if (shot) {
  frame(1.3, Number(params.get('t') ?? 0.4));
  frame(1.3, 0);
  document.body.dataset.ready = '1';
} else {
  let last = performance.now();
  sm.renderer.setAnimationLoop((now) => {
    frame(now / 1000, Math.min((now - last) / 1000, 0.05));
    last = now;
  });
}
