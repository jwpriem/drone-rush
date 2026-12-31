import type { ThemeName } from '../style/themes';

export interface Track {
  name: string;
  hint: string;
  theme: ThemeName;
  /** How fast the others fly, and what each place earns compared to the first track. */
  pace: number;
  prize: number;
}

export const LAPS = 3;
/** Twice the length of the scenery, so every lap passes the same places. */
export const LAP = 1300;

export const TRACKS: Track[] = [
  { name: 'Neonstad', hint: 'Rustige race', theme: 'night', pace: 1, prize: 1 },
  { name: 'Rotskloof', hint: 'Snellere race', theme: 'canyon', pace: 1.09, prize: 1.5 },
  { name: 'Vulkaan', hint: 'Heel snelle race', theme: 'volcano', pace: 1.18, prize: 2 },
];

/** Paid for 1st to 6th place. */
export const PRIZES = [20000, 12000, 8000, 5000, 3000, 2000];

export type Pickup = 'turbo' | 'rocket' | 'shield' | 'bolt';
export const PICKUPS: Record<Pickup, { name: string; icon: string }> = {
  turbo: { name: 'Turbo', icon: 'M3 4l9 8-9 8zM12 4l9 8-9 8z' },
  rocket: { name: 'Raket', icon: 'M12 1c4 3 5 8 4 13l4 5-5-1.5h-6L4 19l4-5C7 9 8 4 12 1zM10.5 19h3L12 23z' },
  shield: { name: 'Schild', icon: 'M12 2 21 6V12C21 17 17 20.5 12 22.5 7 20.5 3 17 3 12V6Z' },
  bolt: { name: 'Bliksem', icon: 'M14 1 4 14h6l-1 9 10-13h-6z' },
};
