export type Mode = 'time' | 'endless';

export interface SaveData {
  cash: number;
  best: Record<Mode, number>;
  /** Highest unlocked level and owned upgrades; filled once levels and the shop exist. */
  level: number;
  upgrades: Record<string, number>;
}
interface Run {
  id: string;
  mode: Mode;
  score: number;
}

const KEY = 'drone-rush-save';
const SERVER = import.meta.env.VITE_SAVE_URL as string | undefined;
/** 32 signs without the look-alikes 0/O and 1/I, so a child can copy the code. */
const SIGNS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const BATCH = 50;

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
const random = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))];
const sum = (runs: Run[]) => runs.reduce((t, r) => t + r.score, 0);

/**
 * Progress lives on the device first and is copied to Neon when there is internet.
 * Finished runs wait in `pending` until the server has booked them, so playing offline loses nothing.
 */
export class SaveSystem {
  readonly data: SaveData = { cash: 0, best: { time: 0, endless: 0 }, level: 1, upgrades: {} };
  /** The secret that gives this progress back on another device. Empty until something is worth saving. */
  code = '';
  onChange = () => {};
  private pending: Run[] = [];
  private known = false; // does the server have this code
  private job: Promise<void> | null = null;

  constructor() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
      this.take(raw);
      if (typeof raw?.code === 'string') this.code = raw.code;
      if (Array.isArray(raw?.pending)) this.pending = raw.pending;
      this.known = raw?.known === true;
    } catch {
      /* keep defaults */
    }
    addEventListener('online', () => void this.sync());
    void this.sync();
  }

  get online() {
    return !!SERVER;
  }
  get saved() {
    return this.known && !this.pending.length;
  }

  /** Banks a finished run and reports whether it set a record. */
  bank(mode: Mode, score: number) {
    const record = score > this.data.best[mode];
    if (score > 0) {
      if (SERVER) this.pending.push({ id: random(16).map((b) => b.toString(16).padStart(2, '0')).join(''), mode, score: Math.round(score) });
      if (record) this.data.best[mode] = score;
      this.data.cash += score;
      this.store();
      void this.sync();
    }
    return record;
  }

  /** Sends what the server does not have yet and takes over its totals. Never throws. */
  sync(): Promise<void> {
    if (!SERVER || (!this.code && !this.data.cash)) return Promise.resolve();
    this.job ??= this.push().catch(() => {}).finally(() => {
      this.job = null;
      this.onChange();
    });
    return this.job;
  }

  private async push() {
    if (!this.code) {
      this.code = random(8).map((b) => SIGNS[b % 32]).join('');
      this.store();
    }
    do {
      const runs = this.pending.slice(0, BATCH);
      const start = this.known ? undefined : { cash: Math.max(0, this.data.cash - sum(this.pending)), ...this.data.best };
      const progress = await this.ask({ code: this.code, start, runs });
      this.known = !!progress; // an erased code is created again on the next sync
      if (progress) {
        this.pending = this.pending.filter((r) => !runs.includes(r));
        this.take(progress);
        for (const r of this.pending) {
          this.data.cash += r.score;
          this.data.best[r.mode] = Math.max(this.data.best[r.mode], r.score);
        }
      }
      this.store();
    } while (this.known && this.pending.length);
  }

  /** Continues with the progress behind another code. The current progress is saved first. */
  async load(input: string): Promise<'ok' | 'unknown' | 'offline'> {
    const code = input.toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (code.length !== 8 || [...code].some((c) => !SIGNS.includes(c))) return 'unknown';
    await this.sync();
    if (this.pending.length || (this.code && !this.known)) return 'offline';
    try {
      const progress = await this.ask({ code, runs: [] });
      if (!progress) return 'unknown';
      this.take(progress);
    } catch {
      return 'offline';
    }
    this.code = code;
    this.known = true;
    this.store();
    this.onChange();
    return 'ok';
  }

  /** Returns null when the server does not know the code. */
  private async ask(body: object): Promise<unknown> {
    const res = await fetch(SERVER!, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`save ${res.status}`);
    return res.json();
  }

  private take(raw: any) {
    this.data.cash = num(raw?.cash);
    this.data.best.time = num(raw?.best?.time);
    this.data.best.endless = num(raw?.best?.endless);
    this.data.level = num(raw?.level) || 1;
    this.data.upgrades = raw?.upgrades && typeof raw.upgrades === 'object' ? raw.upgrades : {};
  }

  private store() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...this.data, code: this.code, known: this.known, pending: this.pending }));
    } catch {
      /* private mode */
    }
  }
}
