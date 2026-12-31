# Drone Rush

High-speed 3D arcade game in the browser, built with Vite, TypeScript and Three.js. All models, textures and effects are generated in code.

**Status:** style proof. One staged scene that sets the look; the game itself comes next.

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
