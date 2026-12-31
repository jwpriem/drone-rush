export type Action = 'rollLeft' | 'rollRight' | 'flip' | 'pause';

const ACTIONS: Record<string, Action> = { KeyQ: 'rollLeft', KeyE: 'rollRight', KeyF: 'flip', Escape: 'pause', KeyP: 'pause' };
const GAME_KEYS = /^(Arrow|Space|Key[WASDQEFCP]$)/;

/** Keyboard and mouse state. Aim is in normalised device coordinates. */
export class Input {
  readonly aim = { x: 0, y: 0.1 };
  active = false;
  private down = new Set<string>();
  private queue: Action[] = [];

  constructor(surface: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (!this.active && e.code !== 'Escape') return;
      if (GAME_KEYS.test(e.code)) e.preventDefault(); // no page scroll, no button press on Space
      if (e.repeat) return;
      this.down.add(e.code);
      if (ACTIONS[e.code]) this.queue.push(ACTIONS[e.code]);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
    addEventListener('pointermove', (e) => {
      this.aim.x = (e.clientX / innerWidth) * 2 - 1;
      this.aim.y = 1 - (e.clientY / innerHeight) * 2;
    });
    surface.addEventListener('pointerdown', (e) => this.down.add(`Mouse${e.button}`));
    addEventListener('pointerup', (e) => this.down.delete(`Mouse${e.button}`));
    addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private any(...codes: string[]) {
    return codes.some((c) => this.down.has(c));
  }
  get x() {
    return Number(this.any('KeyD', 'ArrowRight')) - Number(this.any('KeyA', 'ArrowLeft'));
  }
  get y() {
    return Number(this.any('KeyW', 'ArrowUp')) - Number(this.any('KeyS', 'ArrowDown'));
  }
  get fire() {
    return this.any('Space', 'Mouse0');
  }
  get boost() {
    return this.any('ShiftLeft', 'ShiftRight');
  }
  get focus() {
    return this.any('KeyC', 'Mouse2');
  }
  take() {
    return this.queue.splice(0);
  }
  reset() {
    this.down.clear();
    this.queue.length = 0;
  }
}
