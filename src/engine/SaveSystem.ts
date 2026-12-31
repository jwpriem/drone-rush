import type { Grade } from '../game/levels';
import { Item, Skin, isItem, maxLevel, nextPrice, priceOf } from '../game/shop';

export type Mode = 'time' | 'endless' | 'levels' | 'race';
type Ranked = Exclude<Mode, 'levels' | 'race'>;

export interface SaveData {
  cash: number;
  best: Record<Ranked, number>;
  /** Highest unlocked level, counting from 1; one more than there are once all are finished. */
  level: number;
  /** Owned upgrades and colours with their level, e.g. {laser: 2, gold: 1}. */
  upgrades: Record<string, number>;
}
interface Run {
  id: string;
  mode: Exclude<Mode, 'race'>;
  score: number;
  /** The level this run finished. */
  level?: number;
}

interface Buy {
  item: Item;
  level: number;
}

const KEY = 'drone-rush-save';
const SERVER = import.meta.env.VITE_SAVE_URL as string | undefined;
/** 32 signs without the look-alikes 0/O and 1/I, so a child can copy the code. */
const SIGNS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const BATCH = 50;

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
const random = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))];
const earned = (runs: Run[]) => runs.reduce((t, r) => t + r.score, 0);
const spent = (buys: Buy[]) => buys.reduce((t, b) => t + priceOf(b.item, b.level), 0);

/**
 * Progress lives on the device first and is copied to Neon when there is internet.
 * Finished runs wait in `pending`, and purchases in `buys`, until the server has booked them, so playing offline loses nothing.
 */
export class SaveSystem {
  readonly data: SaveData = { cash: 0, best: { time: 0, endless: 0 }, level: 1, upgrades: {} };
  /** The secret that gives this progress back on another device. Empty until something is worth saving. */
  code = '';
  private listeners: (() => void)[] = [];
  private pending: Run[] = [];
  private buys: Buy[] = [];
  private chosen: Skin = 'start'; // stays on this device
  /** Best place per race track; stays on this device. */
  readonly places: Record<string, number> = {};
  /** Stars per level as bits, and the chosen difficulty; both stay on this device too. */
  readonly stars: Record<number, number> = {};
  grade: Grade = 'normal';
  private known = false; // does the server have this code
  private job: Promise<void> | null = null;

  constructor() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
      this.take(raw);
      if (typeof raw?.code === 'string') this.code = raw.code;
      if (Array.isArray(raw?.pending)) this.pending = raw.pending;
      if (Array.isArray(raw?.buys)) this.buys = raw.buys;
      if (typeof raw?.skin === 'string') this.chosen = raw.skin;
      this.known = raw?.known === true;
      for (const [track, place] of Object.entries(raw?.places ?? {})) if (num(place)) this.places[track] = num(place);
      for (const [level, bits] of Object.entries(raw?.stars ?? {})) if (num(bits)) this.stars[Number(level)] = num(bits) & 7;
      if (['easy', 'normal', 'hard'].includes(raw?.grade)) this.grade = raw.grade;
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
    return this.known && !this.waiting;
  }
  private get waiting() {
    return this.pending.length + this.buys.length;
  }

  /** Calls back whenever cash, upgrades or the code changed. */
  watch(fn: () => void) {
    this.listeners.push(fn);
  }
  private changed() {
    for (const fn of this.listeners) fn();
  }

  get skin(): Skin {
    return this.data.upgrades[this.chosen] ? this.chosen : 'start';
  }
  wear(skin: Skin) {
    this.chosen = skin;
    this.store();
    this.changed();
  }

  /** Buys the next level right away, also offline; the server checks it with the next sync. */
  buy(item: Item) {
    const price = nextPrice(this.data.upgrades, item);
    if (price === null || price > this.data.cash) return false;
    const level = (this.data.upgrades[item] ?? 0) + 1;
    this.data.cash -= price;
    this.data.upgrades[item] = level;
    if (SERVER) this.buys.push({ item, level });
    this.store();
    this.changed();
    void this.sync();
    return true;
  }

  /** Banks a run and reports whether it set a record, or finished a level for the first time. */
  bank(mode: Run['mode'], score: number, finished = 0) {
    const record = mode === 'levels' ? finished >= this.data.level : score > this.data.best[mode];
    if (score > 0) {
      if (SERVER) this.pending.push({ id: random(16).map((b) => b.toString(16).padStart(2, '0')).join(''), mode, score: Math.round(score), level: finished || undefined });
      this.count({ mode, score, level: finished });
      this.store();
      this.changed();
      void this.sync();
    }
    return record;
  }

  /** Adds stars to a level; stars from earlier runs stay. */
  shine(level: number, bits: number) {
    this.stars[level] = (this.stars[level] ?? 0) | bits;
    this.store();
    this.changed();
  }
  choose(grade: Grade) {
    this.grade = grade;
    this.store();
  }

  /** Banks the prize of a race and reports whether the place is a new best. The server knows it as a level that was not finished: that only adds money. */
  bankRace(track: string, place: number, prize: number) {
    const record = place < (this.places[track] ?? 99);
    if (record) this.places[track] = place;
    this.bank('levels', prize);
    return record;
  }

  private count(r: Omit<Run, 'id'>) {
    this.data.cash += r.score;
    if (r.mode !== 'levels') this.data.best[r.mode] = Math.max(this.data.best[r.mode], r.score);
    else if (r.level) this.data.level = Math.max(this.data.level, r.level + 1);
  }

  /** Sends what the server does not have yet and takes over its totals. Never throws. */
  sync(): Promise<void> {
    if (!SERVER || (!this.code && !this.data.cash)) return Promise.resolve();
    this.job ??= this.push().catch(() => {}).finally(() => {
      this.job = null;
      this.changed();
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
      // purchases go with the last runs, so the money for them is always there
      const buys = runs.length === this.pending.length ? [...this.buys] : [];
      const start = this.known ? undefined : this.beforePending();
      const progress = await this.ask({ code: this.code, start, runs, buys });
      this.known = !!progress; // an erased code is created again on the next sync
      if (progress) {
        this.pending = this.pending.filter((r) => !runs.includes(r));
        this.buys = this.buys.filter((b) => !buys.includes(b));
        this.take(progress);
        for (const r of this.pending) this.count(r);
        this.buys = this.buys.filter((b) => {
          const ok = nextPrice(this.data.upgrades, b.item) === priceOf(b.item, b.level) && priceOf(b.item, b.level) <= this.data.cash;
          if (ok) {
            this.data.cash -= priceOf(b.item, b.level);
            this.data.upgrades[b.item] = b.level;
          }
          return ok;
        });
      }
      this.store();
    } while (this.known && this.waiting);
  }

  /** The totals without the runs and purchases that are still to be sent. */
  private beforePending() {
    const upgrades = { ...this.data.upgrades };
    for (const b of this.buys) upgrades[b.item] = Math.min(upgrades[b.item] ?? 0, b.level - 1);
    for (const item in upgrades) if (!upgrades[item]) delete upgrades[item];
    return { cash: Math.max(0, this.data.cash - earned(this.pending) + spent(this.buys)), ...this.data.best, level: this.data.level, upgrades };
  }

  /** Continues with the progress behind another code. The current progress is saved first. */
  async load(input: string): Promise<'ok' | 'unknown' | 'offline'> {
    const code = input.toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (code.length !== 8 || [...code].some((c) => !SIGNS.includes(c))) return 'unknown';
    await this.sync();
    if (this.waiting || (this.code && !this.known)) return 'offline';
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
    this.changed();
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
    this.data.upgrades = {};
    for (const [item, level] of Object.entries(raw?.upgrades ?? {})) {
      if (isItem(item) && num(level)) this.data.upgrades[item] = Math.min(num(level), maxLevel(item));
    }
  }

  private store() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...this.data, code: this.code, known: this.known, pending: this.pending, buys: this.buys, skin: this.chosen, places: this.places, stars: this.stars, grade: this.grade }));
    } catch {
      /* private mode */
    }
  }
}
