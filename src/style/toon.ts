import { BackSide, Color, CustomBlending, AddEquation, OneFactor, SrcAlphaFactor, ZeroFactor, ShaderMaterial, Vector3 } from 'three';
import { PALETTE, col } from './palette';

/** Uniforms shared by every material, so one write per frame updates the world. */
export const shared = {
  uTime: { value: 0 },
  uSunDir: { value: new Vector3(0.1, 0.07, -1).normalize() },
  uHaze: { value: col(PALETTE.haze) },
  uSun: { value: col(PALETTE.sun) },
  uStreetHaze: { value: col(PALETTE.streetHaze) },
  uSkyHigh: { value: col(PALETTE.skyHigh) },
  // the rest differs per level, see themes.ts
  uSkyLow: { value: col(PALETTE.skyLow) },
  uSkyMid: { value: col(PALETTE.skyMid) },
  uRim: { value: new Vector3(1, 0.46, 0.22) },
  uDisc: { value: new Vector3(1, 0.72, 0.35) },
  uCloudLow: { value: new Vector3(0.95, 0.45, 0.42) },
  uCloudHigh: { value: new Vector3(0.42, 0.22, 0.52) },
  uCloud: { value: 0 },
  uStars: { value: 0 },
  uLamps: { value: 1 },
  uLightning: { value: 0 }, // lightning
  // only the canyon uses these
  uRockLow: { value: col('#8a3a30') },
  uRockHigh: { value: col('#e08a4e') },
  uGlow: { value: col('#40e0ff') },
  uPlant: { value: col('#4f8a3a') },
  uWater: { value: col('#1f9ab0') },
  uFoam: { value: col('#e8fff8') },
  uLava: { value: 0 },
};

export const GLSL_COMMON = /* glsl */ `
  uniform float uTime, uLamps, uLightning;
  uniform vec3 uSunDir, uHaze, uSun, uStreetHaze, uSkyHigh, uRim;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.0) * 0.3 + noise(p * 4.3 + 3.0) * 0.15; }
  // Haze glows warm towards the sun and stays violet down in the street and to the sides.
  vec3 applyHaze(vec3 c, vec3 ray, float dist, float density) {
    float s = max(dot(ray, uSunDir), 0.0);
    vec3 h = mix(uStreetHaze, uHaze, pow(s, 14.0));
    h = mix(h, uSun, pow(s, 160.0) * 0.5);
    h = mix(h, uSkyHigh, smoothstep(0.25, 0.8, ray.y) * 0.6);
    h += vec3(0.42, 0.5, 0.6) * uLightning;
    return mix(c, h, 1.0 - exp(-pow(dist * density, 1.45)));
  }
`;

const toonVertex = /* glsl */ `
  attribute vec3 color;
  attribute vec2 aData; // x: surface kind (see KIND in GeoBuilder), y: seed
  varying vec3 vColor, vWorld, vN, vLocal, vLN;
  varying vec2 vData;
  void main() {
    vColor = color; vData = aData; vLocal = position; vLN = normal;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const toonFragment = /* glsl */ `
  ${GLSL_COMMON}
  uniform float uGloss, uHero, uHaze01;
  uniform vec3 uCyan, uMagenta, uOrange, uRockLow, uRockHigh, uGlow, uPlant;
  varying vec3 vColor, vWorld, vN, vLocal, vLN;
  varying vec2 vData;

  // Four hard-ish tones, like flat paint with a slightly brushed border.
  float tone(float x) {
    float s = x * 4.0, i = floor(s);
    return (i + smoothstep(0.42, 0.58, fract(s))) / 4.0;
  }

  void facade(inout vec3 c, inout vec3 glow, float seed) {
    float u = abs(vLN.x) > abs(vLN.z) ? vLocal.z : vLocal.x;
    vec2 size = mix(vec2(1.0, 1.9), vec2(1.7, 1.5), step(0.55, hash(vec2(seed, 3.0))));
    vec2 p = vec2(u, vLocal.y) / size;
    vec2 id = floor(p), f = fract(p);
    vec2 w = fwidth(p);
    float fine = 1.0 - smoothstep(0.35, 0.9, max(w.x, w.y));
    vec2 e = smoothstep(vec2(0.16), vec2(0.16) + w + 0.02, f) * smoothstep(vec2(0.16), vec2(0.16) + w + 0.02, 1.0 - f);
    float pane = e.x * e.y;
    float r = hash(id + seed * 17.0);
    float floorOn = step(0.62, hash(vec2(id.y, seed * 5.0)));
    float lit = step(mix(0.93, 0.66, floorOn), r);
    vec3 warm = mix(vec3(1.0, 0.42, 0.13), vec3(1.0, 0.72, 0.32), hash(id + 9.0));
    vec3 lamp = mix(warm, vec3(0.16, 0.75, 0.85), step(0.8, hash(vec2(seed, floor(id.y / 5.0)))));
    c *= mix(1.0, mix(1.0, 0.55, pane), fine);
    c *= 1.0 - 0.45 * step(0.88, fract(vLocal.y / 13.0 + seed));                // service floors
    glow += lamp * lit * mix(0.09, pane * (0.35 + 0.5 * hash(id + 2.0)), fine) * uLamps;
    // brushed vertical wear so large walls are never flat
    c *= 0.82 + 0.36 * fbm(vec2(u * 0.35 + seed * 9.0, vLocal.y * 0.05));
  }

  // painted layers of stone with a few dark cracks
  vec3 strata() {
    float y = vLocal.y / 3.4 + noise(vLocal.xz * 0.07) * 1.6, layer = floor(y);
    float shade = hash(vec2(layer, 4.0));
    vec3 c = mix(uRockLow, uRockHigh, floor(shade * 4.0) / 3.0);
    c *= 1.0 - 0.3 * smoothstep(0.84, 0.9, fract(y)) * step(0.4, shade);
    return c * (0.84 + 0.32 * fbm(vec2((vLocal.x + vLocal.z) * 0.5, vLocal.y * 0.09)));
  }

  void main() {
    vec3 N = normalize(vN);
    vec3 toCam = cameraPosition - vWorld;
    float dist = length(toCam);
    vec3 V = toCam / dist;
    vec3 base = vColor, glow = vec3(0.0);
    float kind = floor(vData.x + 0.5);

    if (kind == 2.0) {
      gl_FragColor = vec4(applyHaze(base, -V, dist, uHaze01 * 0.55), uHero > 0.5 ? 0.0 : 1.0);
      return;
    }
    if (kind == 1.0) facade(base, glow, vData.y);
    if (kind == 3.0) base *= strata();
    if (kind == 4.0) { base *= uGlow; glow = base * 0.55; }
    if (kind == 5.0) base *= uPlant;

    float form = dot(N, normalize(vec3(-0.35, 0.85, 0.45))) * 0.5 + 0.5;
    float t = tone(form + (fbm(vLocal.xy * 1.7 + vLocal.z) - 0.5) * 0.10);
    vec3 c = base * mix(vec3(0.30, 0.19, 0.52), vec3(1.12, 1.0, 1.12), t);

    // low sun straight ahead: a hard warm edge on everything that faces it
    float sun = smoothstep(0.18, 0.26, dot(N, uSunDir)) + smoothstep(0.55, 0.62, dot(N, uSunDir));
    c += (base * 0.9 + 0.05) * uRim * sun * 0.75;

    // street neon from both sides
    float left = smoothstep(0.35, 0.5, dot(N, normalize(vec3(-1.0, 0.1, 0.35))));
    float right = smoothstep(0.35, 0.5, dot(N, normalize(vec3(1.0, -0.15, 0.4))));
    c += (base * 0.8 + 0.02) * (uCyan * left * 0.45 + uMagenta * right * 0.35) * mix(kind > 2.5 ? 0.08 : 0.35, 1.2, uHero);

    if (uGloss > 0.0) {
      // hull paint picks up teal from above and copper towards the tail
      c += (base + 0.03) * mix(uCyan * 0.5, uOrange * 0.75, smoothstep(-0.4, 2.2, vLocal.z)) * smoothstep(0.1, 0.9, form) * 0.6;
      // painted reflections: a skyline band plus one crisp highlight
      vec3 R = reflect(-V, N);
      float k = R.y + 0.10 * sin(R.x * 5.0 + vLocal.z * 1.5);
      float band = smoothstep(0.02, 0.05, k) - smoothstep(0.26, 0.30, k);
      float line = smoothstep(0.50, 0.53, k) - smoothstep(0.60, 0.63, k);
      vec3 env = mix(uCyan, uOrange, smoothstep(-0.25, 0.45, R.x));
      c += uGloss * (env * band * 0.42 + vec3(0.75, 0.9, 1.0) * line * (uGloss > 1.0 ? 0.5 : 0.14));
      float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
      c += uGloss * mix(uMagenta, uCyan, step(0.0, -N.x)) * smoothstep(0.35, 0.5, fres) * 0.55;
    }
    c += glow;
    gl_FragColor = vec4(applyHaze(c, -V, dist, uHaze01), uHero > 0.5 ? 0.0 : 1.0);
  }
`;

const neon = () => ({
  uCyan: { value: col(PALETTE.cyan) },
  uMagenta: { value: col(PALETTE.magenta) },
  uOrange: { value: col(PALETTE.orange) },
});

/** `hero` surfaces stay sharp in the speed blur (the mask lives in the alpha channel). */
export function toonMaterial(opts: { gloss?: number; hero?: boolean } = {}) {
  return new ShaderMaterial({
    vertexShader: toonVertex,
    fragmentShader: toonFragment,
    uniforms: {
      ...shared,
      ...neon(),
      uGloss: { value: opts.gloss ?? 0 },
      uHero: { value: opts.hero ? 1 : 0 },
      uHaze01: { value: 0.0068 },
    },
  });
}

/** Inverted hull contour with a constant width in screen space. */
export function inkHullMaterial(pixels = 2.4) {
  return new ShaderMaterial({
    side: BackSide,
    uniforms: { uWidth: { value: pixels }, uInk: { value: new Color(PALETTE.ink) } },
    vertexShader: /* glsl */ `
      attribute vec3 aSmooth;
      uniform float uWidth;
      void main() {
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * aSmooth);
        p.xy += normalize(n.xy + 1e-5) * uWidth * 0.0024 * p.w * vec2(projectionMatrix[0][0] / projectionMatrix[1][1], 1.0);
        gl_Position = p;
      }`,
    fragmentShader: /* glsl */ `uniform vec3 uInk; void main() { gl_FragColor = vec4(uInk, 0.0); }`,
  });
}

/** Additive colour that leaves the sharpness mask in alpha untouched. */
export const additive = {
  transparent: true,
  depthWrite: false,
  blending: CustomBlending,
  blendEquation: AddEquation,
  blendSrc: SrcAlphaFactor,
  blendDst: OneFactor,
  blendSrcAlpha: ZeroFactor,
  blendDstAlpha: OneFactor,
} as const;
