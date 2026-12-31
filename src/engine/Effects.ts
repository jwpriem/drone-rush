import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial,
} from 'three';
import { PALETTE, col } from '../style/palette';
import { GLSL_COMMON, additive, shared } from '../style/toon';

/** Light streaks that rush past along the flight axis. */
export class SpeedStreaks {
  readonly mesh: Mesh;
  private material: ShaderMaterial;

  constructor(count = 340) {
    const quad = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    const seed: number[] = [];
    const tint: number[] = [];
    const palette = [PALETTE.cyan, PALETTE.magenta, PALETTE.orange, PALETTE.violet, '#ffb27a'].map((c) => new Color(c));
    let s = 7;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2;
      const d = 6 + Math.pow(r(), 0.7) * 15;
      seed.push(Math.cos(a) * d, Math.max(Math.sin(a) * d, -14), r(), r());
      const c = palette[Math.floor(r() * palette.length)];
      tint.push(c.r, c.g, c.b);
    }
    g.setAttribute('aSeed', new InstancedBufferAttribute(new Float32Array(seed), 4));
    g.setAttribute('aTint', new InstancedBufferAttribute(new Float32Array(tint), 3));
    g.instanceCount = count;
    this.material = new ShaderMaterial({
      ...additive,
      side: DoubleSide,
      uniforms: { ...shared, uTravel: { value: 0 }, uSpeed: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; attribute vec3 aTint;
        uniform float uTravel, uSpeed;
        varying vec2 vP; varying vec3 vTint; varying float vFade;
        void main() {
          float range = 190.0;
          float len = (5.0 + 17.0 * aSeed.w) * uSpeed;
          float z = mod(aSeed.z * range + uTravel * (1.2 + aSeed.w), range) - range + 22.0;
          vec3 head = vec3(aSeed.xy, z + len * 0.5), tail = vec3(aSeed.xy, z - len * 0.5);
          vec3 p = mix(tail, head, position.y + 0.5);
          vec3 side = normalize(cross(head - tail, p - cameraPosition));
          p += side * position.x * (0.05 + 0.11 * aSeed.w);
          vP = position.xy; vTint = aTint;
          vFade = smoothstep(-range, -90.0, z) * (0.35 + 0.65 * aSeed.w);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uSpeed; varying vec2 vP; varying vec3 vTint; varying float vFade;
        void main() {
          float a = (1.0 - smoothstep(0.1, 0.5, abs(vP.x))) * smoothstep(-0.5, 0.35, vP.y) * (1.0 - smoothstep(0.4, 0.5, vP.y));
          gl_FragColor = vec4(vTint * 1.25, a * vFade * clamp(uSpeed, 0.0, 1.0) * 0.8);
        }`,
    });
    this.mesh = new Mesh(g, this.material);
    this.mesh.frustumCulled = false;
  }

  update(metres: number, speed: number) {
    this.material.uniforms.uTravel.value += metres;
    this.material.uniforms.uSpeed.value = speed;
  }
}

/** Rain, or glowing embers that rise, in a box that travels with the camera. */
export class Rain {
  readonly mesh: Mesh;
  private travel = { value: 0 };
  private ember = { value: 0 };

  constructor(count = 420) {
    const quad = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    g.setAttribute('aSeed', new InstancedBufferAttribute(Float32Array.from({ length: count * 3 }, () => Math.random()), 3));
    g.instanceCount = count;
    const m = new ShaderMaterial({
      ...additive,
      side: DoubleSide,
      uniforms: { ...shared, uTravel: this.travel, uEmber: this.ember },
      vertexShader: /* glsl */ `
        attribute vec3 aSeed; uniform float uTime, uTravel, uEmber; varying vec2 vP; varying float vFade;
        void main() {
          vec3 at = vec3(aSeed.x * 44.0 - 22.0, mod(aSeed.y * 34.0 - uTime * mix(34.0 + 10.0 * aSeed.x, -3.0 - 4.0 * aSeed.x, uEmber), 34.0) - 17.0, mod(aSeed.z * 80.0 + uTravel, 80.0) - 84.0);
          at.x += uEmber * sin(uTime * 1.3 + aSeed.y * 40.0) * 1.5;
          at += cameraPosition;
          vec3 dir = normalize(mix(vec3(0.06, -0.8, 0.6), vec3(0.0, 0.3, 1.0), uEmber));
          vec3 p = at + dir * position.y * mix(2.6, 0.5, uEmber);
          p += normalize(cross(dir, p - cameraPosition)) * position.x * mix(0.05, 0.22, uEmber);
          vP = position.xy; vFade = smoothstep(-84.0, -50.0, at.z - cameraPosition.z);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `uniform float uEmber; varying vec2 vP; varying float vFade; void main() { gl_FragColor = vec4(mix(vec3(0.6, 0.78, 0.85), vec3(3.0, 1.1, 0.25), uEmber), (0.5 - abs(vP.x)) * (0.5 - abs(vP.y)) * 1.6 * vFade); }`,
    });
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  show(kind: 'rain' | 'embers' | null) {
    this.mesh.visible = !!kind;
    this.ember.value = kind === 'embers' ? 1 : 0;
  }

  update(metres: number) {
    this.travel.value = (this.travel.value + metres) % 80;
  }
}

/** Double stunt ring: two cyan circles with broken magenta segments, drawn in one quad. */
export class StuntHoop {
  readonly group = new Group();
  readonly radius = 6;
  private material: ShaderMaterial;

  constructor() {
    this.material = new ShaderMaterial({
      ...additive,
      side: DoubleSide,
      uniforms: { ...shared, uFlash: { value: 0 }, uCyan: { value: col(PALETTE.cyan) }, uMagenta: { value: col('#ff0a90') } },
      vertexShader: `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        ${GLSL_COMMON}
        uniform vec3 uCyan, uMagenta; uniform float uFlash; varying vec2 vP;
        float line(float r, float at, float w) { float d = abs(r - at), aa = fwidth(r); return 1.0 - smoothstep(w, w + aa * 1.2, d); }
        float segs(float a, float n, float fill, float spin) { float f = abs(fract((a + spin) / 6.28318 * n) - 0.5); return 1.0 - smoothstep(fill * 0.5, fill * 0.5 + 0.01, f); }
        void main() {
          float r = length(vP), a = atan(vP.y, vP.x);
          float outer = line(r, 6.0, 0.13), inner = line(r, 3.0, 0.09);
          float halo = exp(-abs(r - 6.0) * 2.6) * 0.42 + exp(-abs(r - 3.0) * 3.6) * 0.28;
          float ticks = line(r, 5.62, 0.10) * step(0.72, fract(a / 6.28318 * 90.0)) * 0.55;
          float arcs = line(r, 6.62, 0.12) * segs(a, 5.0, 0.62, uTime * 0.5) + line(r, 3.42, 0.08) * segs(a, 4.0, 0.42, -uTime * 0.8);
          float film = smoothstep(6.0, 3.2, r) * smoothstep(2.6, 5.8, r) * 0.05 + step(r, 6.0) * 0.035;
          vec3 c = uCyan * (outer + inner) * 1.45 + vec3(0.6) * (line(r, 6.0, 0.045) + line(r, 3.0, 0.03));
          c += uCyan * (halo + ticks + film) + uMagenta * (arcs * 1.25 + exp(-abs(r - 6.62) * 3.5) * 0.22);
          float alpha = clamp(outer + inner + halo + ticks + arcs + film + 0.15 * exp(-abs(r - 6.62) * 3.5), 0.0, 1.0) * smoothstep(8.2, 7.2, r);
          float wave = line(r, 3.0 + (1.0 - uFlash) * 5.0, 0.25) * uFlash;
          c = c * (1.0 + uFlash * 1.2) + vec3(1.0, 0.8, 0.95) * wave;
          gl_FragColor = vec4(c, max(alpha, wave * 0.9));
        }`,
    });
    this.group.add(new Mesh(new PlaneGeometry(17, 17), this.material));
  }

  /** 1 right after the player passes, fading to 0. */
  set flash(v: number) {
    this.material.uniforms.uFlash.value = v;
  }
}

/** Beam between two points in the parent's space. */
export function laserBeam(from: [number, number, number], to: [number, number, number], hex: string, width = 0.16) {
  const g = new BufferGeometry();
  const quad = [-1, 0, 1, 0, 1, 1, -1, 0, 1, 1, -1, 1];
  const pos: number[] = [];
  for (let i = 0; i < 12; i += 2) pos.push(quad[i], quad[i + 1], 0);
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  const m = new ShaderMaterial({
    ...additive,
    side: DoubleSide,
    uniforms: { ...shared, uFrom: { value: from }, uTo: { value: to }, uColor: { value: col(hex) }, uWidth: { value: width } },
    vertexShader: /* glsl */ `
      uniform vec3 uFrom, uTo; uniform float uWidth; varying vec2 vP;
      void main() {
        vec3 p = mix(uFrom, uTo, position.y);
        vec3 s = normalize(cross(uTo - uFrom, p - cameraPosition));
        p += s * position.x * uWidth * 3.0; vP = position.xy;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; varying vec2 vP;
      void main() {
        float x = abs(vP.x), core = 1.0 - smoothstep(0.12, 0.22, x), glow = exp(-x * 4.5) * 0.6;
        float a = (core + glow) * mix(1.0, 0.45, vP.y);
        gl_FragColor = vec4(mix(uColor * 1.4, vec3(1.6), core * 0.75), a * (1.0 - smoothstep(0.85, 1.0, x)));
      }`,
  });
  const mesh = new Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}

/** Stylised impact: spiky painted core with long sparks, always facing the camera. */
export function impactBurst(size: number, hex: string, seed = 1) {
  const m = new ShaderMaterial({
    ...additive,
    side: DoubleSide,
    uniforms: { ...shared, uColor: { value: col(hex) }, uSize: { value: size }, uSeed: { value: seed } },
    vertexShader: /* glsl */ `
      uniform float uSize; varying vec2 vP;
      void main() { vP = position.xy * 2.0; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); c.xy += position.xy * uSize * 2.0; gl_Position = projectionMatrix * c; }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform vec3 uColor; uniform float uSeed; varying vec2 vP;
      void main() {
        float r = length(vP), a = atan(vP.y, vP.x) / 6.28318 + 0.5;
        float k = a * 34.0, id = floor(k);
        float len = 0.35 + 0.65 * hash(vec2(id, uSeed));
        float ray = (1.0 - smoothstep(0.0, 0.42 * (1.0 - r / len), abs(fract(k) - 0.5))) * step(r, len) * smoothstep(0.08, 0.2, r);
        float edge = 0.26 + 0.12 * noise(vec2(a * 14.0, uSeed)) ;
        float core = 1.0 - smoothstep(edge - 0.02, edge, r);
        float hot = 1.0 - smoothstep(edge * 0.55, edge * 0.6, r);
        vec3 c = mix(uColor * 1.5, vec3(1.7, 1.35, 0.75), max(hot, ray * 0.35));
        gl_FragColor = vec4(c, clamp(core + ray * 0.9 + exp(-r * 5.0) * 0.5, 0.0, 1.0) * smoothstep(1.0, 0.85, r));
      }`,
  });
  const mesh = new Mesh(new PlaneGeometry(1, 1), m);
  mesh.frustumCulled = false;
  return mesh;
}
