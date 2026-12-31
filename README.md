# Drone Rush

High-speed 3D arcade game in the browser, built with Vite, TypeScript and Three.js. All models, textures and effects are generated in code.

**Status:** playable, with six levels in two worlds, two bosses, races against other drones, Time Attack and Endless Run. All sound is synthesised with the Web Audio API.

## Controls

| Keyboard | iPad | Action |
| --- | --- | --- |
| Arrows / WASD | Slide a finger | Fly |
| Space | Schiet button | Shoot straight ahead; in a race: use the item |
| Shift | Boost button | Boost: one tap uses up the whole meter |
| F | Stunt button | Roll the way you steer, or flip |
| Esc / P | Pauze button | Pause |
| M | Speaker button | Sound on or off |

Hits during a stunt, or right after a hoop, raise the combo to x2, x4 and x8.

## Levels

Zonsondergang, Neonnacht and Onweer each have their own light, speed and mix of targets (`src/game/levels.ts`, colours in `src/style/themes.ts`). The first two end at a finish hoop, the third with the boss (`src/engine/Boss.ts`): break both blue generators, then the red core. A stunt dodges its plasma balls. Finishing a level opens the next one.

Rotskloof, Kristalkloof and Vulkaan play in a canyon (`src/engine/canyon.ts`) instead of the city. Vulkaan ends with a harder boss: it also fires a laser, after a red line has shown where, and sends out mini drones. Shooting down all of them gives a shield back. Halfway its core it hides once more until the last mini drones are gone.

Every level gets faster towards the finish. Red drones shoot after a red glow (a stunt dodges it), and fences, narrow gaps and falling rocks have to be flown around (`src/engine/Hazards.ts`). Later levels forgive less when a shot is a little off. Both bosses have a second, faster phase halfway. Makkelijk, Normaal and Moeilijk scale all of this (`GRADES` in `src/game/levels.ts`).

A level has three stars: finished, hit at most once, and a combo of x8. Stars and the chosen difficulty stay on the device.

## Race

Three laps against five other drones on one of three tracks (`src/game/tracks.ts`, rules in `src/engine/Race.ts`). Boxes hold a turbo, rocket, shield or lightning, which the big button uses. Hoops give speed, a stunt dodges a rocket. The others speed up when they fall behind and ease off when they lead. The prize goes into the piggy bank; the best place per track stays on the device.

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

## Loading

The logo and a loading bar show until the fonts and shaders are ready. `public/sw.js` keeps the built files on the device: the page itself comes from the network first, so an update shows up at the next launch, and without internet the game still opens.

## Saved progress

Progress is stored on the device first and copied to a Neon Postgres database (project `drone-rush`, Frankfurt) when there is internet. A player is a random 8-character code, without a name, e-mail or password. Entering that code under "Mijn code" continues the same progress on another device.

- `neon/schema.sql`: tables plus `sync_progress`, which books runs and purchases once and returns the totals. `level` is the highest unlocked level.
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
