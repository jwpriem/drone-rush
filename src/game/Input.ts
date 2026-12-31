export type Action = 'stunt' | 'pause';

const ACTIONS: Record<string, Action> = { KeyF: 'stunt', KeyQ: 'stunt', KeyE: 'stunt', Escape: 'pause', KeyP: 'pause' };
const GAME_KEYS = /^(Arrow|Space|Key[WASDQEFP]$)/;

/** Keyboard or touch. A finger anywhere on the screen drags the drone along; the big buttons do the rest. */
export class Input {
  active = false;
  /** Finger movement since the last frame, as a fraction of the short screen side. */
  private drag = { x: 0, y: 0 };
  private finger: number | null = null;
  private last = { x: 0, y: 0 };
  private down = new Set<string>();
  private held = new Map<number, string>();
  private queue: Action[] = [];

  constructor(surface: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (GAME_KEYS.test(e.code)) e.preventDefault(); // no page scroll, no button press on Space
      if (e.repeat) return;
      this.down.add(e.code);
      if (ACTIONS[e.code]) this.queue.push(ACTIONS[e.code]);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.reset());

    surface.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || this.finger !== null) return;
      this.finger = e.pointerId;
      this.last = { x: e.clientX, y: e.clientY };
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.finger) return;
      const unit = Math.min(innerWidth, innerHeight);
      this.drag.x += (e.clientX - this.last.x) / unit;
      this.drag.y -= (e.clientY - this.last.y) / unit;
      this.last = { x: e.clientX, y: e.clientY };
    });
    const release = (e: PointerEvent) => {
      if (e.pointerId === this.finger) this.finger = null;
      this.held.delete(e.pointerId);
    };
    addEventListener('pointerup', release);
    addEventListener('pointercancel', release);

    document.querySelectorAll<HTMLElement>('[data-press]').forEach((b) => {
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (!this.active) return;
        const name = b.dataset.press!;
        if (name === 'stunt' || name === 'pause') this.queue.push(name);
        else this.held.set(e.pointerId, name);
      });
    });
    addEventListener('contextmenu', (e) => e.preventDefault());
    // iPadOS still zooms on pinch and double tap unless these are cancelled
    for (const type of ['gesturestart', 'dblclick']) document.addEventListener(type, (e) => e.preventDefault());
    addEventListener('pointerdown', (e) => e.pointerType === 'touch' && document.body.classList.add('touch'), true);
  }

  private any(...codes: string[]) {
    return codes.some((c) => this.down.has(c));
  }
  private pressing(name: string) {
    return [...this.held.values()].includes(name);
  }
  get x() {
    return Number(this.any('KeyD', 'ArrowRight')) - Number(this.any('KeyA', 'ArrowLeft'));
  }
  get y() {
    return Number(this.any('KeyW', 'ArrowUp')) - Number(this.any('KeyS', 'ArrowDown'));
  }
  get fire() {
    return this.any('Space') || this.pressing('fire');
  }
  get boost() {
    return this.any('ShiftLeft', 'ShiftRight') || this.pressing('boost');
  }
  takeDrag() {
    const d = this.drag;
    this.drag = { x: 0, y: 0 };
    return d;
  }
  take() {
    return this.queue.splice(0);
  }
  reset() {
    this.down.clear();
    this.held.clear();
    this.queue.length = 0;
    this.finger = null;
    this.drag = { x: 0, y: 0 };
  }
}
