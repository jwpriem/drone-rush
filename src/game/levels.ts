import type { ThemeName } from '../style/themes';

export type BossName = 'storm' | 'volcano';

export interface Level {
  name: string;
  hint: string;
  theme: ThemeName;
  /** Metres to the finish, or to the boss. */
  length: number;
  boss: BossName | null;
  /** Paid once per finished run. */
  bonus: number;
  cruise: number; // metres per second
  gap: number; // metres between groups of hoops and targets
  /** Chance of a trio of drones, then of a pair of discs; the rest brings barrels. */
  mix: [number, number];
}

export const LEVELS: Level[] = [
  { name: 'Zonsondergang', hint: 'Vlieg naar de finish', theme: 'dusk', length: 2800, boss: null, bonus: 10000, cruise: 42, gap: 84, mix: [0.55, 0.3] },
  { name: 'Neonnacht', hint: 'Sneller en drukker', theme: 'night', length: 3600, boss: null, bonus: 20000, cruise: 48, gap: 76, mix: [0.3, 0.4] },
  { name: 'Onweer', hint: 'Versla de eindbaas', theme: 'storm', length: 2600, boss: 'storm', bonus: 40000, cruise: 50, gap: 76, mix: [0.3, 0.3] },
  { name: 'Rotskloof', hint: 'Vlieg door de kloof', theme: 'canyon', length: 3400, boss: null, bonus: 50000, cruise: 50, gap: 74, mix: [0.4, 0.3] },
  { name: 'Kristalkloof', hint: 'Nog sneller vliegen', theme: 'crystal', length: 4200, boss: null, bonus: 60000, cruise: 54, gap: 72, mix: [0.3, 0.35] },
  { name: 'Vulkaan', hint: 'Deze eindbaas schiet terug', theme: 'volcano', length: 3000, boss: 'volcano', bonus: 100000, cruise: 54, gap: 74, mix: [0.35, 0.3] },
];

/** The time and endless modes. */
export const FREE = { cruise: 46, gap: 78, mix: [0.32, 0.3] as [number, number] };
