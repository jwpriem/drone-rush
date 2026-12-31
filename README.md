# Drone Rush

High-speed 3D arcade game in the browser, built with Vite, TypeScript and Three.js. All models, textures and effects are generated in code.

**Status:** first playable version with Time Attack and Endless Run. The hangar shop is still to come. All sound is synthesised with the Web Audio API.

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

## Run

```sh
npm install
npm run dev
npm run build   # type check + bundle into dist/
```

Add `?shot=a` (moodboard composition) or `?shot=chase` (in-game camera) to freeze the scene for screenshots.

## Deploy on DigitalOcean App Platform

Create a static site from this repository with:

- Build Command: `npm run build`
- Output Directory: `dist`
