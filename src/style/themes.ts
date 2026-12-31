import { PALETTE } from './palette';
import { shared } from './toon';
import type { Place } from '../engine/WorldGenerator';

export type ThemeName = 'dusk' | 'night' | 'storm' | 'canyon' | 'crystal' | 'volcano';
type RGB = [number, number, number];

interface Theme {
  haze: string; sun: string; streetHaze: string; skyLow: string; skyMid: string; skyHigh: string;
  rim: RGB; disc: RGB; cloudLow: RGB; cloudHigh: RGB; cloud: number; stars: number; lamps: number;
  /** Colours of the canyon; themes without them play in the city. */
  rocks?: { low: string; high: string; glow: string; plant: string; water: string; foam: string; lava: number };
}

const THEMES: Record<ThemeName, Theme> = {
  dusk: {
    haze: PALETTE.haze, sun: PALETTE.sun, streetHaze: PALETTE.streetHaze, skyLow: PALETTE.skyLow, skyMid: PALETTE.skyMid, skyHigh: PALETTE.skyHigh,
    rim: [1, 0.46, 0.22], disc: [1, 0.72, 0.35], cloudLow: [0.95, 0.45, 0.42], cloudHigh: [0.42, 0.22, 0.52], cloud: 0, stars: 0, lamps: 1,
  },
  night: {
    haze: '#3A2FA0', sun: '#7FA8FF', streetHaze: '#1C1650', skyLow: '#5A3AB8', skyMid: '#231B66', skyHigh: '#0A0A24',
    rim: [0.3, 0.42, 1], disc: [0.75, 0.88, 1], cloudLow: [0.4, 0.22, 0.7], cloudHigh: [0.12, 0.1, 0.32], cloud: 0, stars: 1, lamps: 1.6,
  },
  storm: {
    haze: '#5B7480', sun: '#A9C0B8', streetHaze: '#263442', skyLow: '#7C9490', skyMid: '#3F5260', skyHigh: '#18212C',
    rim: [0.42, 0.62, 0.62], disc: [0, 0, 0], cloudLow: [0.28, 0.36, 0.4], cloudHigh: [0.07, 0.1, 0.14], cloud: 1, stars: 0, lamps: 1.25,
  },
  canyon: {
    haze: '#F0B088', sun: '#FFF0C4', streetHaze: '#8A6CA6', skyLow: '#FFD8A2', skyMid: '#62B8DC', skyHigh: '#2A74BE',
    rim: [1, 0.62, 0.3], disc: [1, 0.95, 0.7], cloudLow: [1, 0.86, 0.74], cloudHigh: [0.86, 0.9, 1], cloud: 0, stars: 0, lamps: 1,
    rocks: { low: '#A8452E', high: '#F0A05A', glow: '#30D8F0', plant: '#5C9A3A', water: '#1C9CB4', foam: '#E4FFF6', lava: 0 },
  },
  crystal: {
    haze: '#3E9CB0', sun: '#C4FFE6', streetHaze: '#232A66', skyLow: '#46BCAE', skyMid: '#2A4E94', skyHigh: '#10123A',
    rim: [0.3, 0.9, 0.8], disc: [0.8, 1, 0.95], cloudLow: [0.2, 0.6, 0.6], cloudHigh: [0.16, 0.2, 0.5], cloud: 0, stars: 1, lamps: 1,
    rocks: { low: '#34386E', high: '#7A70B8', glow: '#3CFFD0', plant: '#1F7A78', water: '#0C4C78', foam: '#7CF4FF', lava: 0 },
  },
  volcano: {
    haze: '#C4482C', sun: '#FFB468', streetHaze: '#4A1A2C', skyLow: '#EE6030', skyMid: '#74222E', skyHigh: '#200D1A',
    rim: [1, 0.36, 0.12], disc: [1, 0.6, 0.3], cloudLow: [0.8, 0.2, 0.1], cloudHigh: [0.16, 0.06, 0.09], cloud: 0.8, stars: 0, lamps: 1,
    rocks: { low: '#3A2630', high: '#7C4844', glow: '#FF7A1E', plant: '#2A1C22', water: '#F03C10', foam: '#FFC246', lava: 1 },
  },
};

/** Recolours the whole world, whose materials all read these uniforms, and tells which place belongs to it. */
export function setTheme(name: ThemeName): Place {
  const t = THEMES[name];
  shared.uHaze.value.set(t.haze);
  shared.uSun.value.set(t.sun);
  shared.uStreetHaze.value.set(t.streetHaze);
  shared.uSkyLow.value.set(t.skyLow);
  shared.uSkyMid.value.set(t.skyMid);
  shared.uSkyHigh.value.set(t.skyHigh);
  shared.uRim.value.set(...t.rim);
  shared.uDisc.value.set(...t.disc);
  shared.uCloudLow.value.set(...t.cloudLow);
  shared.uCloudHigh.value.set(...t.cloudHigh);
  shared.uCloud.value = t.cloud;
  shared.uStars.value = t.stars;
  shared.uLamps.value = t.lamps;
  shared.uLightning.value = 0;
  if (!t.rocks) return 'city';
  shared.uRockLow.value.set(t.rocks.low);
  shared.uRockHigh.value.set(t.rocks.high);
  shared.uGlow.value.set(t.rocks.glow);
  shared.uPlant.value.set(t.rocks.plant);
  shared.uWater.value.set(t.rocks.water);
  shared.uFoam.value.set(t.rocks.foam);
  shared.uLava.value = t.rocks.lava;
  return 'canyon';
}
