import { Color } from 'three';

/** Accents come from the moodboard labels, the rest is sampled from its city panorama. */
export const PALETTE = {
  magenta: '#FF007F',
  cyan: '#00F0FF',
  orange: '#FF6600',
  violet: '#8A4DE8',
  navy: '#241546',
  ink: '#0C0718',
  sun: '#F8C79A',
  skyLow: '#E88A86',
  skyMid: '#74509A',
  skyHigh: '#2C2358',
  haze: '#A8608F',
  streetHaze: '#3E2C6B',
  } as const;

export const col = (hex: string, strength = 1) => new Color(hex).multiplyScalar(strength);
