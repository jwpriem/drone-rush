import { Group, Matrix4, Mesh } from 'three';
import { GeoBuilder, KIND } from './GeoBuilder';
import { flame, flameMaterial } from './drone';
import { PALETTE } from '../style/palette';
import { inkHullMaterial, toonMaterial } from '../style/toon';

type V3 = [number, number, number];

function solid(b: GeoBuilder, ink: number) {
  const g = b.build(true);
  const group = new Group();
  group.add(new Mesh(g, toonMaterial({ gloss: 0.6, hero: true })), new Mesh(g, inkHullMaterial(ink)));
  return group;
}

/** Eight-sided slab, seen from the front. */
const slab = (z: number, w: number, h: number): V3[] => [
  [-w * 0.6, -h, z], [w * 0.6, -h, z], [w, -h * 0.4, z], [w, h * 0.35, z], [w * 0.55, h, z], [-w * 0.55, h, z], [-w, h * 0.35, z], [-w, -h * 0.4, z],
];

export const GENERATOR_X = 5.4;

export interface BossSkin {
  hull: string;
  light: string;
  rotor: string;
  /** Extra plates and spikes. */
  armour?: string;
}
export const BOSS_SKINS: Record<'storm' | 'volcano', BossSkin> = {
  storm: { hull: '#3A2142', light: '#8A3560', rotor: PALETTE.magenta },
  volcano: { hull: '#2A2230', light: '#B8461E', rotor: '#ff5a1e', armour: '#5A4650' },
};

/** The giant robot drone. Its face looks along +z, towards the player. */
export function createBoss({ hull, light, rotor, armour }: BossSkin) {
  const b = new GeoBuilder();
  b.loft([slab(-3.4, 1.6, 1.2), slab(-1.8, 3.1, 2.5), slab(1, 3.4, 2.7), slab(2.3, 2.6, 2.0)], true, (_s, i) => b.paint(i === 3 || i === 5 ? light : hull, i === 4 ? 0.8 : 1));
  for (const s of [-1, 1]) {
    b.with(new Matrix4().makeScale(s, 1, 1), () => {
      // angry eyes above the core
      b.paint('#ff3a2a', 2, KIND.emissive).quad([0.5, 1.25, 2.52], [1.9, 1.55, 2.4], [1.8, 2.0, 2.3], [0.5, 1.55, 2.45]);
      // horns
      b.paint(light).loft([
        [[1.2, 2.3, 0.8], [2.2, 2.0, 0.8], [2.2, 2.0, -0.6], [1.2, 2.3, -0.6]],
        [[2.9, 4.6, 0.5], [3.1, 4.5, 0.5], [3.1, 4.5, 0.2], [2.9, 4.6, 0.2]],
      ]);
      // shoulder and the socket that holds a generator
      b.paint(hull, 0.85).box(4, 0, -0.6, 3, 1.5, 1.8);
      b.with(new Matrix4().makeRotationX(Math.PI / 2).setPosition(GENERATOR_X, 0, 0), () =>
        b.lathe([[0, -1.2], [2.2, -1.2], [2.6, -0.4], [2.6, 0.5], [2.1, 0.7], [1.9, 0.1], [0, 0]], 20, (r) =>
          r === 4 ? b.paint(PALETTE.orange, 1.3, KIND.emissive) : b.paint(r === 2 ? light : '#2a2036'),
        ),
      );
      // rotors above and below
      for (const [x, y, z] of [[8.2, 2.6, -1.2], [7.6, -2.6, -1]] as V3[]) {
        b.paint(hull).loft([
          [[5.6, y * 0.2 - 0.4, z], [5.6, y * 0.2 + 0.4, z], [5.6, y * 0.2 + 0.4, z + 0.8], [5.6, y * 0.2 - 0.4, z + 0.8]],
          [[x, y - 0.2, z], [x, y + 0.2, z], [x, y + 0.2, z + 0.5], [x, y - 0.2, z + 0.5]],
        ]);
        b.with(new Matrix4().makeTranslation(x, y, z), () => {
          b.lathe([[2, -0.35], [2.25, -0.2], [2.25, 0.25], [2, 0.38], [1.8, 0.25], [1.8, -0.25], [2, -0.35]], 28, (r) =>
            r === 0 ? b.paint(rotor, 1.6, KIND.emissive) : b.paint(r === 2 ? '#57525f' : '#2b2836'),
          );
          b.paint('#2b2836').box(0, 0, 0, 3.7, 0.12, 0.3);
          b.box(0, 0, 0, 0.3, 0.12, 3.7);
        });
      }
      if (armour) {
        // spiked shoulder plates and a second, longer pair of guns
        b.paint(armour).box(3.7, 1.5, -0.4, 3.4, 0.7, 2.6, 0.8);
        for (const x of [2.7, 3.8, 4.9]) b.with(new Matrix4().makeTranslation(x, 1.7, 0), () => b.paint(light).lathe([[0.45, 0], [0, 2.2]], 5));
        b.paint(armour, 0.7).box(3.4, -1.7, 1.2, 0.9, 0.9, 5);
        b.paint('#ff2d3a', 2, KIND.emissive).box(3.4, -1.7, 3.75, 0.55, 0.55, 0.1);
      }
      // cannon that throws the plasma balls
      b.paint('#23202f').box(2.1, -2.7, 1, 1, 1, 3);
      b.paint(PALETTE.orange, 2, KIND.emissive).box(2.1, -2.7, 2.55, 0.6, 0.6, 0.1);
    });
  }
  const group = solid(b, 1.6);
  const jet = flameMaterial(rotor, 1);
  for (const x of [-7.9, 7.9]) {
    const f = flame(jet, 0.8, 5);
    f.rotation.x = Math.PI / 2;
    f.position.set(x, -3, -1);
    group.add(f);
  }
  // two shutters that hide the core until the generators are gone
  const shutters = [-1, 1].map((s) => {
    const p = new GeoBuilder();
    p.paint('#4a3a5c').box(s * 0.85, -0.5, 2.75, 1.7, 2.6, 0.45);
    p.paint(PALETTE.orange, 1.2, KIND.emissive).box(s * 0.12, -0.5, 3, 0.12, 2.2, 0.06);
    const g = solid(p, 1.2);
    group.add(g);
    return g;
  });
  return { group, shutters };
}

/** Glowing weak spot. */
export function createWeakSpot(radius: number, hex: string) {
  const b = new GeoBuilder();
  const ball: [number, number][] = Array.from({ length: 9 }, (_, i) => [Math.sin((i / 8) * Math.PI) * radius, -Math.cos((i / 8) * Math.PI) * radius]);
  b.paint(hex, 1.5, KIND.emissive).lathe(ball, 20, (r) => b.paint(r === 3 || r === 4 ? '#ffffff' : hex, 1.5, KIND.emissive));
  return solid(b, 1.4);
}
