import PRICES from '../../neon/save/prices.json';

export type Item = keyof typeof PRICES;
export type Skin = 'start' | 'cyan' | 'pink' | 'gold';
type Owned = Record<string, number>;

export const isItem = (id: string): id is Item => Object.hasOwn(PRICES, id);
/** Price of the next level, or null when there is nothing left to buy. */
export const nextPrice = (owned: Owned, item: Item): number | null => PRICES[item][owned[item] ?? 0] ?? null;
export const priceOf = (item: Item, level: number) => PRICES[item][level - 1] ?? 0;
export const maxLevel = (item: Item) => PRICES[item].length;

/** `next[n]` tells what the step from level n to n + 1 brings. */
export const UPGRADES: { item: Item; name: string; icon: string; next: string[] }[] = [
  {
    item: 'laser', name: 'Laser', icon: 'M10 1h4v9h-4zM3 7h3v9H3zM18 7h3v9h-3zM10 14h4v9h-4z',
    next: ['Sneller schieten', 'Nog sneller schieten', 'Twee schoten tegelijk'],
  },
  {
    item: 'turbo', name: 'Turbo', icon: 'M3 4l9 8-9 8zM12 4l9 8-9 8z',
    next: ['Snellere boost van 4 seconden', 'Nog sneller, 5 seconden lang', 'Supersnel, 6 seconden lang'],
  },
  {
    item: 'aim', name: 'Richthulp', icon: 'M10.5 1h3v6h-3zM10.5 17h3v6h-3zM1 10.5h6v3H1zM17 10.5h6v3h-6zM9 9h6v6H9z',
    next: ['Je raakt sneller iets', 'Nog makkelijker raak', 'Bijna altijd raak'],
  },
];

export const COLOURS: { skin: Skin; name: string; swatch: string }[] = [
  { skin: 'start', name: 'Oranje', swatch: '#ff6600' },
  { skin: 'cyan', name: 'Blauw', swatch: '#00d8f0' },
  { skin: 'pink', name: 'Roze', swatch: '#ff2d95' },
  { skin: 'gold', name: 'Goud', swatch: '#ffc02e' },
];

/** What the owned upgrades do in the game. */
export function gear(owned: Owned) {
  const level = (item: Item) => Math.min(owned[item] ?? 0, maxLevel(item));
  return {
    cooldown: [0.13, 0.1, 0.075, 0.075][level('laser')],
    twin: level('laser') >= 3,
    boostSpeed: [32, 38, 44, 52][level('turbo')],
    boostSeconds: [3, 4, 5, 6][level('turbo')],
    aimAssist: [1.6, 2.3, 3, 3.8][level('aim')],
  };
}
export type Gear = ReturnType<typeof gear>;
