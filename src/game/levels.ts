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
  /** Metres per second gained between start and finish. */
  ramp: number;
  /** Chance that a drone is a red one that shoots, and that a group is replaced by something to fly around. */
  guns: number;
  walls: number;
  /** 1 forgives a shot that is a little off as in the other modes, 0 does not at all. The upgrade always helps in full. */
  forgive: number;
}

export const LEVELS: Level[] = [
  { name: 'Zonsondergang', hint: 'Vlieg naar de finish', theme: 'dusk', length: 2800, boss: null, bonus: 10000, cruise: 42, gap: 82, mix: [0.55, 0.3], ramp: 8, guns: 0, walls: 0.15, forgive: 1 },
  { name: 'Neonnacht', hint: 'Rode drones schieten', theme: 'night', length: 3600, boss: null, bonus: 20000, cruise: 46, gap: 76, mix: [0.4, 0.3], ramp: 13, guns: 0.35, walls: 0.25, forgive: 0.85 },
  { name: 'Onweer', hint: 'Versla de eindbaas', theme: 'storm', length: 2600, boss: 'storm', bonus: 40000, cruise: 48, gap: 76, mix: [0.4, 0.25], ramp: 12, guns: 0.4, walls: 0.28, forgive: 0.75 },
  { name: 'Rotskloof', hint: 'Pas op voor rotsen', theme: 'canyon', length: 3400, boss: null, bonus: 50000, cruise: 48, gap: 74, mix: [0.45, 0.25], ramp: 15, guns: 0.45, walls: 0.34, forgive: 0.65 },
  { name: 'Kristalkloof', hint: 'Nog sneller vliegen', theme: 'crystal', length: 4200, boss: null, bonus: 60000, cruise: 52, gap: 72, mix: [0.45, 0.25], ramp: 17, guns: 0.5, walls: 0.36, forgive: 0.55 },
  { name: 'Vulkaan', hint: 'Deze eindbaas schiet terug', theme: 'volcano', length: 3000, boss: 'volcano', bonus: 100000, cruise: 52, gap: 74, mix: [0.45, 0.25], ramp: 16, guns: 0.55, walls: 0.36, forgive: 0.45 },
];

/** The time and endless modes. */
export const FREE = { cruise: 46, gap: 78, mix: [0.32, 0.3] as [number, number], guns: 0, walls: 0 };

/** Chosen by the player, for the levels only. */
export type Grade = 'easy' | 'normal' | 'hard';
export const GRADES: Record<Grade, {
  name: string;
  shields: number;
  /** Multiplies guns and walls. */
  danger: number;
  ramp: number;
  /** Speed at which shots come closer. */
  shots: number;
  forgive: number;
  /** Health of the boss, and the time between its attacks. */
  health: number;
  calm: number;
  bonus: number;
}> = {
  easy: { name: 'Makkelijk', shields: 5, danger: 0.5, ramp: 0.4, shots: 75, forgive: 1.6, health: 0.75, calm: 1.4, bonus: 1 },
  normal: { name: 'Normaal', shields: 3, danger: 1, ramp: 1, shots: 95, forgive: 1, health: 1, calm: 1, bonus: 1 },
  hard: { name: 'Moeilijk', shields: 3, danger: 1.4, ramp: 1.5, shots: 115, forgive: 0.4, health: 1.35, calm: 0.75, bonus: 1.5 },
};

/** Stars of a level, kept as bits: finished, hardly any damage, highest combo. */
export const STAR = { done: 1, safe: 2, combo: 4 } as const;
export const SAFE_HITS = 1;
