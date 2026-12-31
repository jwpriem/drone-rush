export type Mode = 'time' | 'endless';

export interface SaveData {
  cash: number;
  best: Record<Mode, number>;
}

const KEY = 'drone-rush-save';
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/** Reads and writes progress. Storage can be missing or corrupt, the game then simply starts fresh. */
export class SaveSystem {
  readonly data: SaveData = { cash: 0, best: { time: 0, endless: 0 } };

  constructor() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
      this.data.cash = num(raw?.cash);
      this.data.best.time = num(raw?.best?.time);
      this.data.best.endless = num(raw?.best?.endless);
    } catch {
      /* keep defaults */
    }
  }

  /** Banks a finished run and reports whether it set a record. */
  bank(mode: Mode, score: number) {
    const record = score > this.data.best[mode];
    if (record) this.data.best[mode] = score;
    this.data.cash += score;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      /* private mode */
    }
    return record;
  }
}
