import { Group, Vector3 } from 'three';
import { SpeedStreaks, StuntHoop, impactBurst, laserBeam } from './engine/Effects';
import type { SceneManager } from './engine/SceneManager';
import type { WorldGenerator } from './engine/WorldGenerator';
import { SKINS, createDrone, createJet } from './models/drone';
import { PALETTE } from './style/palette';
import { shared } from './style/toon';

type View = 'a' | 'chase';

/** Frozen, staged scenes (`?shot=a`, `?shot=chase`) to compare the look with the moodboard. */
export function renderStyleShot(sm: SceneManager, world: WorldGenerator, streaks: SpeedStreaks, v: View) {
  const hoop = new StuntHoop();
  const player = createDrone(SKINS.player, { hero: true, ink: 1.5, jets: true });
  const rivalInHoop = createDrone(SKINS.rival, { hero: true, ink: 1 });
  const rivalAbove = createDrone(SKINS.rival, { hero: true, ink: 1 });
  const jet = createJet();
  const fights = new Group();
  sm.scene.add(hoop.group, player.group, rivalInHoop.group, rivalAbove.group, jet, fights);
  const place = (g: Group, p: [number, number, number], r: [number, number, number], s = 1) => {
    g.position.set(...p);
    g.rotation.set(...r, 'YXZ');
    g.scale.setScalar(s);
  };
  function burst(p: [number, number, number], size: number, hex: string, seed: number) {
    const b = impactBurst(size, hex, seed);
    b.position.set(...p);
    fights.add(b);
  }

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

  const { camera } = sm;
  if (v === 'a') {
    camera.fov = 58;
    camera.position.set(0, 1.9, 0);
    camera.up.set(0.07, 1, 0).normalize();
    camera.lookAt(new Vector3(0.7, 0.35, -12));
  } else {
    camera.fov = 68;
    player.group.rotation.set(-0.06, -0.08, -0.16, 'YXZ');
    camera.position.set(0, 2.7, 7.6);
    camera.lookAt(new Vector3(0.6, 1.7, -14));
  }
  camera.updateProjectionMatrix();
  shared.uTime.value = 1.3;
  world.advance(25);
  streaks.update(25, 1);
  sm.focusBlur(0.1);
  sm.render();
  sm.render();
}
