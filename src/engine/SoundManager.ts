import type { Kind } from './TargetField';

const KEY = 'drone-rush-muted';
/** Major pentatonic steps: any two notes sound good together, whatever the player hits. */
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
const note = (step: number, base = 523.25) => base * 2 ** (SCALE[Math.min(step, SCALE.length - 1)] / 12);

interface Tone {
  type?: OscillatorType;
  from: number;
  to?: number;
  time: number;
  gain: number;
  delay?: number;
}

/** All sound is synthesised, so there is nothing to download. */
export class SoundManager {
  muted = false;
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private engine!: { a: OscillatorNode; b: OscillatorNode; filter: BiquadFilterNode; gain: GainNode; wind: GainNode };

  constructor() {
    try {
      this.muted = localStorage.getItem(KEY) === '1';
    } catch {
      /* private mode */
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.ctx?.suspend();
      else this.unlock(false);
    });
  }

  /** Browsers only start audio from a tap or key press, so call this from one. */
  unlock(create = true) {
    if (!this.ctx) {
      if (!create || typeof AudioContext === 'undefined') return;
      this.build(new AudioContext());
    }
    // iPadOS also parks the context as "interrupted" after a call or app switch
    if (this.ctx!.state !== 'running') void this.ctx!.resume().catch(() => {});
  }

  private build(ctx: AudioContext) {
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.ratio.value = 8;
    this.master.connect(limiter).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const osc = (type: OscillatorType, detune: number) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.detune.value = detune;
      o.start();
      return o;
    };
    const a = osc('sawtooth', -8);
    const b = osc('triangle', 9);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const gain = ctx.createGain();
    gain.gain.value = 0;
    a.connect(filter);
    b.connect(filter);
    filter.connect(gain).connect(this.master);

    const air = ctx.createBufferSource();
    air.buffer = this.noise;
    air.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 900;
    band.Q.value = 0.6;
    const wind = ctx.createGain();
    wind.gain.value = 0;
    air.connect(band).connect(wind).connect(this.master);
    air.start();
    this.engine = { a, b, filter, gain, wind };
  }

  toggle() {
    this.muted = !this.muted;
    try {
      localStorage.setItem(KEY, this.muted ? '1' : '0');
    } catch {
      /* private mode */
    }
    this.unlock();
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ctx.currentTime, 0.02);
    return this.muted;
  }

  /** Motor hum: rises with boost and wavers a little with steering. Pass `null` to silence it. */
  hum(thrust: number | null, steer = 0) {
    if (!this.ctx) return;
    const { a, b, filter, gain, wind } = this.engine;
    const t = this.ctx.currentTime;
    const k = thrust ?? 0;
    const pitch = 74 + k * 52 + Math.abs(steer) * 5;
    a.frequency.setTargetAtTime(pitch, t, 0.08);
    b.frequency.setTargetAtTime(pitch * 2, t, 0.08);
    filter.frequency.setTargetAtTime(300 + k * 700, t, 0.08);
    gain.gain.setTargetAtTime(thrust === null ? 0 : 0.075 + k * 0.035, t, 0.08);
    wind.gain.setTargetAtTime(thrust === null ? 0 : 0.012 + k * 0.05, t, 0.12);
  }

  private tone({ type = 'sine', from, to = from, time, gain, delay = 0 }: Tone) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.muted) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + time);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + time);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + time + 0.02);
  }

  private burst(kind: BiquadFilterType, from: number, to: number, time: number, gain: number) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.muted) return;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = kind;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + time);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + time);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random() * 0.8);
    s.stop(t + time + 0.02);
  }

  laser() {
    const from = 1250 + Math.random() * 120;
    this.tone({ type: 'square', from, to: 260, time: 0.1, gain: 0.055 });
    this.tone({ type: 'sine', from: from * 1.5, to: 420, time: 0.08, gain: 0.07 });
  }

  /** `level` is the combo step 0..3; higher combos ring higher. */
  hit(kind: Kind, level: number) {
    if (kind === 'barrel') this.explosion();
    else this.burst('lowpass', 1800, 160, 0.22, 0.22);
    this.tone({ type: 'triangle', from: note(level + 1), time: 0.22, gain: 0.2 });
    this.tone({ from: note(level + 3), time: 0.3, gain: 0.12, delay: 0.05 });
    if (kind === 'gold') for (let i = 0; i < 4; i++) this.tone({ type: 'triangle', from: note(i * 2, 1046.5), time: 0.25, gain: 0.12, delay: 0.1 + i * 0.07 });
  }

  explosion() {
    this.burst('lowpass', 1400, 60, 0.75, 0.5);
    this.tone({ from: 130, to: 34, time: 0.55, gain: 0.4 });
  }

  hoop(level: number) {
    [0, 2, 4].forEach((s, i) => this.tone({ type: 'triangle', from: note(level + s), time: 0.42, gain: 0.17, delay: i * 0.06 }));
    this.burst('bandpass', 500, 3200, 0.35, 0.12);
  }

  stunt() {
    this.burst('bandpass', 350, 2400, 0.5, 0.26);
  }

  crash() {
    this.burst('lowpass', 900, 80, 0.4, 0.5);
    this.tone({ type: 'sawtooth', from: 300, to: 70, time: 0.4, gain: 0.16 });
  }

  /** Soft tick for each of the last seconds. */
  tick() {
    this.tone({ type: 'triangle', from: 880, time: 0.09, gain: 0.16 });
  }

  /** Two-tone alarm when the boss arrives. */
  alarm() {
    for (let i = 0; i < 4; i++) this.tone({ type: 'sawtooth', from: i % 2 ? 294 : 392, time: 0.26, gain: 0.12, delay: i * 0.28 });
    this.tone({ from: 60, to: 42, time: 1.4, gain: 0.3 });
  }
  dent() {
    this.tone({ type: 'square', from: 980 + Math.random() * 200, to: 500, time: 0.07, gain: 0.05 });
  }
  ball() {
    this.tone({ type: 'sawtooth', from: 520, to: 130, time: 0.45, gain: 0.09 });
  }
  pickup() {
    [0, 3, 1, 5].forEach((s, i) => this.tone({ type: 'square', from: note(s, 659.25), time: 0.1, gain: 0.05, delay: i * 0.06 }));
  }
  rocket() {
    this.burst('bandpass', 400, 2600, 0.6, 0.3);
    this.tone({ type: 'sawtooth', from: 160, to: 620, time: 0.5, gain: 0.08 });
  }
  /** Start signal: three low beeps and a high one. */
  beep(go: boolean) {
    this.tone({ type: 'square', from: go ? 880 : 440, time: go ? 0.6 : 0.2, gain: 0.09 });
  }

  /** A red drone shoots. */
  spit() {
    this.tone({ type: 'square', from: 420, to: 120, time: 0.22, gain: 0.07 });
  }

  /** Rising whine that warns of the boss's laser. */
  charge() {
    this.tone({ type: 'sawtooth', from: 220, to: 940, time: 0.75, gain: 0.07 });
  }
  zap() {
    this.tone({ type: 'square', from: 700, to: 90, time: 0.2, gain: 0.09 });
  }
  thunder() {
    this.burst('lowpass', 420, 50, 1.8, 0.35);
  }

  /** Cash register: two quick clinks and a rising chime. */
  buy() {
    this.burst('highpass', 5000, 7000, 0.08, 0.1);
    [2, 4, 5, 7].forEach((s, i) => this.tone({ type: 'triangle', from: note(s, 659.25), time: 0.3, gain: 0.17, delay: i * 0.07 }));
  }

  finish(record: boolean) {
    const steps = record ? [0, 2, 3, 5, 7] : [3, 2, 0];
    steps.forEach((s, i) => this.tone({ type: 'triangle', from: note(s), time: i === steps.length - 1 ? 0.8 : 0.24, gain: 0.22, delay: 0.1 + i * 0.13 }));
  }
}
