# Drone Rush

High-speed 3D arcade game in the browser, built with Vite, TypeScript and Three.js. All models, textures and effects are generated in code.

**Status:** first playable version with Time Attack and Endless Run. All sound is synthesised with the Web Audio API.

## Controls

| Keyboard | iPad | Action |
| --- | --- | --- |
| Arrows / WASD | Slide a finger | Fly |
| Space | Schiet button | Shoot straight ahead |
| Shift | Boost button | Boost |
| F | Stunt button | Roll the way you steer, or flip |
| Esc / P | Pauze button | Pause |
| M | Speaker button | Sound on or off |

Hits during a stunt, or right after a hoop, raise the combo to x2, x4 and x8.

## Hangar

Points buy upgrades: a faster and finally double laser, a stronger boost, more aim assist, and three drone colours. Prices are in `neon/save/prices.json`, which the game and the Neon Function share. What each level does is in `src/game/shop.ts`.

Buying works offline. The server checks each purchase against its own prices and totals at the next sync, and a resent purchase is never paid twice. The colour a player wears stays on the device.

## Run

```sh
npm install
npm run dev
npm run build   # type check + bundle into dist/
```

Add `?shot=a` (moodboard composition) or `?shot=chase` (in-game camera) to freeze the scene for screenshots.

## Saved progress

Progress is stored on the device first and copied to a Neon Postgres database (project `drone-rush`, Frankfurt) when there is internet. A player is a random 8-character code, without a name, e-mail or password. Entering that code under "Mijn code" continues the same progress on another device.

- `neon/schema.sql`: tables plus `sync_progress`, which books runs and purchases once and returns the totals. `level` is ready for the levels.
- `neon/save`: the Neon Function between the game and the database. The database credentials exist only there.
- `.env.production`: the public address of that function. `npm run dev` has none, so local play stays local.

Pushing to `main` deploys the game, not the function. After a change in `neon/`, run this before merging, database first:

```sh
psql "$DATABASE_URL" -f neon/schema.sql
npx neon functions deploy save --src neon/save --project-id bold-paper-44347487 --branch main
```

## Deploy on DigitalOcean App Platform

Create a static site from this repository with:

- Build Command: `npm run build`
- Output Directory: `dist`
