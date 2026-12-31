/** Both worlds are rows of chunks that move towards the camera and are reused. */
export const CHUNK = 130;
export const CHUNKS = 5;
export const ROAD_Y = -16;

/** Small seeded generator: the same seed always gives the same scenery. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
