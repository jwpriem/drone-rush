import { PALETTE } from './palette';
import { shared } from './toon';

export type ThemeName = 'dusk' | 'night' | 'storm';
type RGB = [number, number, number];

interface Theme {
  haze: string; sun: string; streetHaze: string; skyLow: string; skyMid: string; skyHigh: string;
  rim: RGB; disc: RGB; cloudLow: RGB; cloudHigh: RGB; cloud: number; stars: number; lamps: number;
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
};

/** Recolours the whole city; every material reads these uniforms. */
export function setTheme(name: ThemeName) {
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
}
