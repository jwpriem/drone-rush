import {
  DepthTexture, FloatType, Group, HalfFloatType, Material, MathUtils, Mesh, NearestFilter, NoToneMapping, Object3D, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { PALETTE, col } from '../style/palette';

const TOUCH = matchMedia('(any-pointer: coarse)').matches;
const fullscreen = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Renders the scene, then draws ink lines wherever the depth buffer folds or breaks. */
class InkedScenePass extends Pass {
  readonly target: WebGLRenderTarget;
  private quad: FullScreenQuad;
  readonly ink: ShaderMaterial;

  constructor(private scene: Scene, private camera: PerspectiveCamera) {
    super();
    this.target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: TOUCH ? 2 : 4 });
    this.target.depthTexture = new DepthTexture(1, 1, FloatType);
    this.target.depthTexture.minFilter = this.target.depthTexture.magFilter = NearestFilter;
    this.ink = new ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tColor: { value: this.target.texture },
        tDepth: { value: this.target.depthTexture },
        uTexel: { value: new Vector2() },
        uNear: { value: camera.near },
        uFar: { value: camera.far },
        uInk: { value: col(PALETTE.ink) },
        uWidth: { value: 1 },
      },
      vertexShader: fullscreen,
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor, tDepth; uniform vec2 uTexel; uniform float uNear, uFar, uWidth; uniform vec3 uInk;
        varying vec2 vUv;
        // 1/z is linear in screen space on any plane, so its second derivative is zero except at folds and silhouettes
        float inv(vec2 uv) { float d = texture2D(tDepth, uv).r; return mix(1.0 / uNear, 1.0 / uFar, d); }
        float fold(vec2 o, float c) { return abs(inv(vUv + o) + inv(vUv - o) - 2.0 * c); }
        void main() {
          vec4 c = texture2D(tColor, vUv);
          float z = inv(vUv);
          vec2 t = uTexel * uWidth;
          float e = max(max(fold(vec2(t.x, 0.0), z), fold(vec2(0.0, t.y), z)), max(fold(t, z), fold(vec2(t.x, -t.y), z)) * 0.8) / z;
          float dist = 1.0 / z;
          float ink = smoothstep(0.0016, 0.006, e) * 0.75 + smoothstep(0.02, 0.08, e) * 0.25;
          ink *= 1.0 - smoothstep(60.0, 260.0, dist);
          float lum = dot(c.rgb, vec3(0.3, 0.5, 0.2));
          ink *= 1.0 - smoothstep(0.45, 1.0, lum);         // never ink over light sources
          gl_FragColor = vec4(mix(c.rgb, uInk, ink * 0.88), c.a);
        }`,
    });
    this.quad = new FullScreenQuad(this.ink);
  }

  setSize(w: number, h: number) {
    this.target.setSize(w, h);
    this.ink.uniforms.uTexel.value.set(1 / w, 1 / h);
    this.ink.uniforms.uWidth.value = Math.max(1, h / 1000);
  }

  render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget) {
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
}

/** Speed blur from the vanishing point, then grading and sRGB output. */
class FinishPass extends Pass {
  readonly uniforms;
  readonly material: ShaderMaterial;
  private quad: FullScreenQuad;

  constructor(mask: WebGLRenderTarget) {
    super();
    const m = new ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDiffuse: { value: null },
        tMask: { value: mask.texture },
        uCentre: { value: new Vector2(0.5, 0.5) },
        uBlur: { value: 0.1 },
        uAspect: { value: 1 },
        uGrain: { value: 0 },
      },
      vertexShader: fullscreen,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse, tMask; uniform vec2 uCentre; uniform float uBlur, uAspect, uGrain; varying vec2 vUv;
        float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        vec3 shoulder(vec3 c) { return mix(c, 0.8 + 0.2 * (1.0 - exp(-(c - 0.8) / 0.55)), step(0.8, c)); }
        void main() {
          vec2 dir = vUv - uCentre; float r = length(dir * vec2(uAspect, 1.0));
          float keep = texture2D(tMask, vUv).a;            // 0 on the drones: they stay sharp
          vec3 sharp = texture2D(tDiffuse, vUv).rgb;
          float amount = uBlur * smoothstep(0.22, 1.05, r) * keep;
          vec3 sum = sharp; float total = 1.0;
          float j = hash(gl_FragCoord.xy) - 0.5;
          for (int i = 1; i <= 18; i++) {
            vec2 uv = vUv - dir * amount * (float(i) + j) / 18.0;
            float w = texture2D(tMask, uv).a;
            sum += texture2D(tDiffuse, uv).rgb * w; total += w;
          }
          vec3 c = mix(sharp, sum / total, keep);
          float v = length((vUv - 0.5) * vec2(1.05, 1.0));
          c *= mix(vec3(1.0), vec3(0.42, 0.34, 0.62), smoothstep(0.38, 0.86, v));
          float l = dot(c, vec3(0.3, 0.55, 0.15));
          c = max(mix(vec3(l), c, 1.2), 0.0);
          c *= mix(0.72, 1.08, smoothstep(0.0, 0.32, l));      // deepen the painted shadows
          c = shoulder(c);
          c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
          c += (hash(gl_FragCoord.xy + uGrain) - 0.5) * 0.022;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.material = m;
    this.uniforms = m.uniforms;
    this.quad = new FullScreenQuad(m);
  }

  setSize(w: number, h: number) {
    this.uniforms.uAspect.value = w / h;
  }

  render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget) {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
}

export class SceneManager {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(58, 1, 0.3, 1400);
  readonly finish: FinishPass;
  private composer: EffectComposer;
  private inked: InkedScenePass;
  private bloom = new UnrealBloomPass(new Vector2(256, 256), 0.17, 0.5, 0.8);
  private vanish = new Vector3();
  private scale = 1;
  private frameMs = 16;
  private framesSeen = 0;
  private triedAt = 0;
  private settled = false;

  constructor(private parent: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = NoToneMapping; // tone curves wash the neon out; FinishPass has its own shoulder
    parent.prepend(this.renderer.domElement);
    const inked = (this.inked = new InkedScenePass(this.scene, this.camera));
    this.finish = new FinishPass(inked.target);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(inked);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.finish);
    this.resize();
    // home screen apps on iPad settle on their final size after launch, often without a resize event
    new ResizeObserver(() => this.resize()).observe(parent);
  }

  /** Compiles shaders side by side in the background, instead of one by one in the first frame that needs them. */
  async compile(objects: Object3D[]) {
    const { renderer, camera, scene } = this;
    renderer.setRenderTarget(this.inked.target); // programs depend on where they draw to
    const jobs = objects.map((o) => renderer.compileAsync(o, camera, scene));
    renderer.setRenderTarget(null);
    await Promise.all(jobs);
  }

  /** The same for the post-processing. */
  async compileEffects() {
    const { renderer, camera, bloom } = this;
    const quads = (materials: Material[]) => {
      const g = new Group();
      for (const m of materials) g.add(new Mesh(new PlaneGeometry(), m));
      return g;
    };
    renderer.setRenderTarget(this.inked.target);
    const effects = renderer.compileAsync(quads([this.inked.ink, bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial]), camera);
    renderer.setRenderTarget(null);
    await Promise.all([effects, renderer.compileAsync(quads([this.finish.material]), camera)]);
  }

  /** Centres the speed blur on the point where the street vanishes. */
  focusBlur(amount: number) {
    this.camera.updateMatrixWorld();
    const p = this.camera.position;
    this.vanish.set(p.x, p.y, p.z - 500).project(this.camera);
    this.finish.uniforms.uCentre.value.set(MathUtils.clamp(this.vanish.x, -1, 1) * 0.5 + 0.5, MathUtils.clamp(this.vanish.y, -1, 1) * 0.5 + 0.5);
    this.finish.uniforms.uBlur.value = amount;
  }

  /** Lowers the render resolution when frames keep arriving late, so slower GPUs stay playable. */
  watchFrameTime(ms: number) {
    if (ms > 250) return; // tab was hidden
    this.frameMs += (ms - this.frameMs) * 0.05;
    if (this.settled || ++this.framesSeen < 90) return;
    this.framesSeen = 0;
    if (this.triedAt && this.frameMs > this.triedAt * 0.92) {
      this.scale /= 0.8; // no gain, so something else caps the rate (battery saver): take the sharper picture
      this.settled = true;
    } else if (this.frameMs < 21 || this.scale <= 0.5) {
      this.triedAt = 0;
      return;
    } else {
      this.triedAt = this.frameMs;
      this.scale *= 0.8;
    }
    this.resize();
  }

  private resize() {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, TOUCH ? 1.4 : 1.75) * this.scale);
    const w = this.parent.clientWidth || innerWidth;
    const h = this.parent.clientHeight || innerHeight;
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render() {
    this.composer.render();
  }
}
