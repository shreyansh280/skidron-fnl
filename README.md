# APEX HORIZON

An open-world 3D driving game that runs in the browser, built for an arcade feel. Everything is procedural: terrain, meshes, colours, and (later) audio. It uses no external assets.

## Stack
Vite · React 18 · TypeScript (strict) · Tailwind v4 · Framer Motion (UI only) · raw Three.js · Zustand. The vehicle uses a custom arcade raycast model; there is no physics engine.

## Run locally
```bash
npm install
npm run dev        # http://localhost:5173
npm run typecheck  # optional strict TS check
```

## Controls
WASD / arrows drive · Space handbrake · Shift boost · C camera (chase / hood / cinematic) · R reset · Esc pause · Gamepad (RT/LT, left stick, A handbrake, B/RB boost, Y camera, X reset, Start pause).

## Deploy (Netlify)
1. Push the repo to Git and import it in Netlify.
2. The build settings come from `netlify.toml` (`npm run build`, publish `dist`).
3. Deploy. Every push to `main` redeploys automatically.

## Roadmap
See `PLAN.md`. Phase 1 (engine, streaming terrain, Trail Hatch, physics, chase cam) is done. Still to come: biomes, roads, the full car roster and garage (Phase 2); loading and title screens, the full HUD, minimap, day/night, particles and audio (Phase 3); and the performance pass, touch controls and deploy headers (Phase 4).
