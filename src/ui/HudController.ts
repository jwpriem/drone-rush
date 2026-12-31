import './style.css';
import type { PerspectiveCamera, Vector3 } from 'three';
import type { Mode, SaveSystem } from '../engine/SaveSystem';
import { GRADES, Grade, LEVELS, SAFE_HITS, STAR } from '../game/levels';
import { PICKUPS, Pickup, TRACKS } from '../game/tracks';
import { COLOURS, Item, UPGRADES, maxLevel, nextPrice } from '../game/shop';

export type State = 'menu' | 'playing' | 'paused' | 'over' | 'code' | 'shop' | 'levels' | 'tracks';
export const money = (n: number) => `$${Math.round(n).toLocaleString('nl-NL')}`;
export const decimal = (n: number) => n.toFixed(1).replace('.', ',');

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const stars = (bits: number) => Object.values(STAR).filter((b) => bits & b).length;
const row = (n: number) => '★'.repeat(n) + `<i>${'★'.repeat(3 - n)}</i>`;
const SHIELD = '<svg viewBox="0 0 24 24"><path d="M12 2 21 6V12C21 17 17 20.5 12 22.5 7 20.5 3 17 3 12V6Z"/></svg>';

export interface HudFrame {
  cash: number;
  /** Small line under the score. */
  note: string;
  mode: Mode;
  time: number;
  shields: number;
  /** Shields at the start, so lost ones can be shown. */
  maxShields: number;
  mult: number;
  combo: number;
  speed: number;
  boost: number;
  boostState: '' | 'on' | 'empty';
  /** Bar under the shields: way to the finish, or what is left of the boss. */
  goal: { text: string; left: number; boss: boolean } | null;
  /** Only in a race: own place, what the player holds, and where everybody is, from 0 to 1. */
  race: { place: number; item: Pickup | null; marks: { at: number; colour: string }[] } | null;
  aim: { x: number; y: number };
  locked: boolean;
}

/** Everything drawn in the DOM: gauges, reticle, popups and the menu screens. */
export class HudController {
  private text = new Map<string, string>();
  private spread = 0;
  private hit = 0;
  private fire = ''; // the normal face of the fire button

  constructor(
    private on: {
      play: (mode: Mode) => void;
      level: (index: number) => void;
      track: (index: number) => void;
      again: () => void;
      resume: () => void;
      mute: () => boolean;
      menu: () => void;
      code: () => void;
      shop: () => void;
      buy: (item: Item) => boolean;
    },
  ) {
    const mode = () => (document.querySelector<HTMLInputElement>('[name=mode]:checked')?.value ?? 'levels') as Mode;
    $('play').addEventListener('click', () => on.play(mode()));
    $('again').addEventListener('click', on.again);
    $('shopPlay').addEventListener('click', () => on.play(mode()));
    $('resume').addEventListener('click', on.resume);
    document.querySelectorAll('[data-menu]').forEach((b) => b.addEventListener('click', on.menu));
    $('openCode').addEventListener('click', on.code);
    document.querySelectorAll('[data-shop]').forEach((b) => b.addEventListener('click', on.shop));
    const mute = $('mute');
    mute.addEventListener('click', () => {
      this.showMuted(on.mute());
      mute.blur();
    });
    addEventListener('keydown', (e) => e.code === 'KeyM' && !e.repeat && !(e.target instanceof HTMLInputElement && e.target.type === 'text') && this.showMuted(on.mute()));
    $('ticks').innerHTML = Array.from({ length: 10 }, (_, i) => `<line y1="-40" y2="-36" transform="rotate(${-135 + i * 30})"/>`).join('');
  }

  show(state: State) {
    document.body.dataset.state = state;
    const focus = { menu: 'play', paused: 'resume', over: 'again', playing: '', code: '', shop: '', levels: '', tracks: '' }[state];
    if (focus) $(focus).focus({ preventScroll: true });
    else (document.activeElement as HTMLElement | null)?.blur();
  }

  showMuted(muted: boolean) {
    $('mute').classList.toggle('off', muted);
    $('mute').setAttribute('aria-label', muted ? 'Geluid aan' : 'Geluid uit');
  }

  private set(id: string, value: string) {
    if (this.text.get(id) === value) return false;
    this.text.set(id, value);
    $(id).textContent = value;
    return true;
  }

  update(f: HudFrame, dt: number) {
    this.set('cash', f.race ? `${f.race.place}e` : money(f.cash));
    this.showRace(f.race);
    this.set('best', f.note);
    const goal = $('goal');
    goal.hidden = !f.goal;
    if (f.goal) {
      this.set('goalText', f.goal.text);
      goal.classList.toggle('boss', f.goal.boss);
      $('goalBar').style.width = `${f.goal.left * 100}%`;
    }
    const timer = $('timer');
    if (f.mode === 'time') {
      this.set('timer', decimal(Math.max(0, f.time)));
      timer.classList.toggle('low', f.time < 10);
    } else {
      const html = Array.from({ length: f.maxShields }, (_, i) => (i < f.shields ? SHIELD : SHIELD.replace('<svg', '<svg class="gone"'))).join('');
      if (this.text.get('timer') !== html) timer.innerHTML = html;
      this.text.set('timer', html);
      timer.classList.remove('low');
    }
    const combo = $('combo');
    if (this.set('mult', `x${f.mult}`)) {
      combo.classList.remove('pop');
      void combo.offsetWidth; // restarts the animation
      if (f.mult > 1) combo.classList.add('pop');
    }
    combo.classList.toggle('on', f.mult > 1);
    $('comboBar').style.width = `${f.combo * 100}%`;
    $('boostBar').style.width = `${f.boost * 100}%`;

    $('boostButton').dataset.boost = f.boostState;
    this.set('kmh', String(Math.round(f.speed)));
    const k = Math.min(f.speed / 400, 1);
    $('needle').setAttribute('transform', `rotate(${-135 + k * 270})`);
    $('speedArc').style.strokeDasharray = `${k * 100} 200`;

    this.spread = Math.max(0, this.spread - dt * 7);
    this.hit = Math.max(0, this.hit - dt);
    const r = $<SVGElement>('reticle');
    const { clientWidth: w, clientHeight: h } = $('stage');
    r.style.transform = `translate(${(f.aim.x * 0.5 + 0.5) * w}px, ${(0.5 - f.aim.y * 0.5) * h}px) scale(${1 + this.spread * 0.3 - (f.locked ? 0.12 : 0)})`;
    r.classList.toggle('lock', f.locked);
    r.classList.toggle('hitting', this.hit > 0);
  }

  private showRace(race: HudFrame['race']) {
    document.body.classList.toggle('race', !!race);
    const held = race?.item ?? null;
    const key = race ? (held ?? 'none') : 'fire';
    if (this.text.get('item') !== key) {
      this.text.set('item', key);
      const b = $('fireButton');
      this.fire ||= b.innerHTML;
      const face = held ? `<svg viewBox="0 0 24 24"><path d="${PICKUPS[held].icon}"/></svg>${PICKUPS[held].name}` : '';
      b.innerHTML = race ? face || '<span>Pak een doos</span>' : this.fire;
      b.classList.toggle('empty', !!race && !held);
      $('item').innerHTML = face;
    }
    if (!race) return;
    const map = $('marks');
    while (map.childElementCount < race.marks.length) map.append(document.createElement('i'));
    race.marks.forEach((m, i) => {
      const dot = map.children[i] as HTMLElement;
      dot.style.left = `${Math.min(1, m.at) * 100}%`;
      dot.style.background = m.colour;
    });
  }

  recoil() {
    this.spread = 1;
  }
  hitmark() {
    this.hit = 0.14;
  }

  popup(text: string, colour: string, at: Vector3, camera: PerspectiveCamera) {
    const p = at.clone().project(camera);
    const b = document.createElement('b');
    b.textContent = text;
    b.style.setProperty('--c', colour);
    b.style.left = `${Math.min(92, Math.max(8, p.x * 50 + 50))}%`;
    b.style.top = `${Math.min(80, Math.max(16, 50 - p.y * 50))}%`;
    b.addEventListener('animationend', () => b.remove());
    const box = $('popups');
    if (box.childElementCount > 10) box.firstElementChild?.remove();
    box.append(b);
  }

  /** The screen where a child copies the code or fills in one from another device. */
  bindSave(save: SaveSystem) {
    const input = $<HTMLInputElement>('codeInput');
    const draw = () => {
      $('openCode').hidden = !save.online;
      $('myCode').textContent = save.code.replace(/^(.{4})/, '$1-');
      $('codeNote').textContent = !save.code
        ? 'Speel eerst een rondje. Daarna krijg je hier een code.'
        : save.saved
          ? 'Je punten zijn opgeslagen. Schrijf de code op, dan kun je op een andere iPad verder spelen.'
          : 'Je punten staan nog alleen op dit apparaat. Ze worden opgeslagen zodra er internet is.';
    };
    save.watch(draw);
    draw();
    $('codeForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const out = $('codeResult');
      const old = save.code;
      out.textContent = 'Even zoeken...';
      const result = await save.load(input.value);
      out.textContent = {
        ok: `Gelukt! Je spaarpot is ${money(save.data.cash)}.${old && old !== save.code ? ` Je oude code was ${old.slice(0, 4)}-${old.slice(4)}.` : ''}`,
        unknown: 'Deze code bestaat niet. Kijk de letters nog eens na.',
        offline: 'Dat lukt nu niet. Is er internet? Probeer het zo nog eens.',
      }[result];
      if (result === 'ok') input.value = '';
    });
  }

  /** One card per level: locked, open or finished. */
  bindLevels(save: SaveSystem) {
    for (const [id, g] of Object.entries(GRADES)) {
      const label = document.createElement('label');
      label.innerHTML = `<input type="radio" name="grade" value="${id}" ${id === save.grade ? 'checked' : ''} /><b>${g.name}</b>`;
      label.querySelector('input')!.addEventListener('change', () => save.choose(id as Grade));
      $('grades').append(label);
    }
    const cards = LEVELS.map((l, i) => {
      const b = document.createElement('button');
      b.className = `level ${l.theme}`;
      b.innerHTML = `<span>${i + 1}</span><em></em><b>${l.name}</b><small></small>`;
      b.addEventListener('click', () => this.on.level(i));
      $('levelCards').append(b);
      return b;
    });
    const draw = () =>
      cards.forEach((b, i) => {
        const open = i < save.data.level;
        const done = i + 1 < save.data.level;
        b.disabled = !open;
        b.classList.toggle('done', done);
        b.querySelector('small')!.textContent = done ? 'Gehaald!' : open ? LEVELS[i].hint : `Haal eerst level ${i}`;
        const n = done || save.stars[i + 1] ? stars(save.stars[i + 1] ?? STAR.done) : 0;
        b.querySelector('em')!.innerHTML = open ? row(n) : '';
        b.querySelector('em')!.setAttribute('aria-label', `${n} van 3 sterren`);
      });
    save.watch(draw);
    draw();
  }

  /** One card per race track, with the best place so far. */
  bindTracks(save: SaveSystem) {
    const cards = TRACKS.map((t, i) => {
      const b = document.createElement('button');
      b.className = `level ${t.theme}`;
      b.innerHTML = `<span></span><b>${t.name}</b><small></small>`;
      b.addEventListener('click', () => this.on.track(i));
      $('trackCards').append(b);
      return b;
    });
    const draw = () =>
      cards.forEach((b, i) => {
        const best = save.places[TRACKS[i].name];
        b.classList.toggle('done', best === 1);
        b.querySelector('span')!.textContent = best ? `${best}e` : '';
        b.querySelector('small')!.textContent = best === 1 ? 'Gewonnen!' : TRACKS[i].hint;
      });
    save.watch(draw);
    draw();
  }

  /** The hangar: a row per upgrade and a button per colour. A colour that is not owned yet is bought and put on in one tap. */
  bindShop(save: SaveSystem) {
    const button = (label: string, act: () => void) => {
      const b = document.createElement('button');
      b.className = 'buy';
      b.innerHTML = label;
      b.addEventListener('click', act);
      return b;
    };
    const rows = UPGRADES.map((u) => {
      const row = document.createElement('div');
      row.className = 'upgrade';
      row.innerHTML = `<svg viewBox="0 0 24 24"><path d="${u.icon}"/></svg><div><b>${u.name}</b><span class="pips" role="img">${'<i></i>'.repeat(maxLevel(u.item))}</span><small></small></div>`;
      const buy = button('', () => {
        if (!this.on.buy(u.item)) return;
        row.classList.remove('bought');
        void row.offsetWidth; // restarts the animation
        row.classList.add('bought');
      });
      row.append(buy);
      $('upgrades').append(row);
      return { ...u, row, buy };
    });
    const colours = COLOURS.map((c) => {
      const b = button(`<i style="--c:${c.swatch}"></i><b>${c.name}</b><small></small>`, () => {
        if (c.skin === 'start' || save.data.upgrades[c.skin] || this.on.buy(c.skin)) save.wear(c.skin);
      });
      b.className = 'colour';
      $('colours').append(b);
      return { ...c, b };
    });

    const draw = () => {
      const { cash, upgrades } = save.data;
      $('shopCash').textContent = money(cash);
      let affordable = false;
      const offer = (b: HTMLButtonElement, price: number | null) => {
        b.disabled = price !== null && price > cash;
        affordable ||= price !== null && price <= cash;
      };
      for (const r of rows) {
        const level = upgrades[r.item] ?? 0;
        const price = nextPrice(upgrades, r.item);
        r.row.querySelectorAll('.pips i').forEach((p, i) => p.classList.toggle('on', i < level));
        r.row.querySelector('.pips')!.setAttribute('aria-label', `Niveau ${level} van ${maxLevel(r.item)}`);
        r.row.querySelector('small')!.textContent = price === null ? 'Helemaal klaar!' : price > cash ? `${r.next[level]}. Nog ${money(price - cash)} sparen` : r.next[level];
        r.buy.textContent = price === null ? 'Max' : money(price);
        r.buy.setAttribute('aria-label', price === null ? `${r.name} is klaar` : `Koop ${r.name} voor ${money(price)}`);
        offer(r.buy, price);
        r.buy.disabled ||= price === null;
      }
      for (const c of colours) {
        const price = c.skin === 'start' ? null : nextPrice(upgrades, c.skin);
        const worn = save.skin === c.skin;
        c.b.classList.toggle('worn', worn);
        c.b.setAttribute('aria-pressed', String(worn));
        c.b.querySelector('small')!.textContent = worn ? 'Aan' : price === null ? 'Kies' : money(price);
        offer(c.b, price);
      }
      document.querySelectorAll('[data-shop]').forEach((b) => b.classList.toggle('new', affordable));
    };
    save.watch(draw);
    draw();
  }

  result(r: { title: string; news: string; again: string; cash: number; bank: number; targets: number; hoops: number; stunts: number; stars?: number }) {
    const goals: [number, string][] = [[STAR.done, 'Gehaald'], [STAR.safe, `Hoogstens ${SAFE_HITS} keer geraakt`], [STAR.combo, 'Combo x8']];
    $('stars').innerHTML = r.stars === undefined ? '' : goals.map(([bit, text]) => `<span class="${r.stars! & bit ? 'on' : ''}"><b>★</b>${text}</span>`).join('');
    $('overTitle').textContent = r.title;
    $('again').textContent = r.again;
    $('total').textContent = money(r.cash);
    $('record').textContent = `${r.news}Spaarpot: ${money(r.bank)}`;
    $('sTargets').textContent = String(r.targets);
    $('sHoops').textContent = String(r.hoops);
    $('sStunts').textContent = String(r.stunts);
  }
}
