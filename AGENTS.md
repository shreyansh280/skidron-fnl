# AGENTS.md — APEX HORIZON

Browser open-world driving game. Client-only Vite + React 18 + raw Three.js. No backend. **Continue from `PLAN.md`.** The user builds in phases and expects each later phase to change only the files it needs.

## Layout
- `src/engine` — `game.ts` orchestrator (renderer, scene, wiring), `loop.ts` fixed 60 Hz accumulator + render alpha, `input.ts` keyboard/gamepad → `InputState` + consumable actions, `camera.ts` rig (chase/hood/cinematic), `quality.ts` presets + adaptive resolution.
- `src/world` — `noise.ts` seeded simplex/hash/math, `terrain.ts` **pure** `heightAt/biomeAt/surfaceAt` (+ grip tables), shared by terrain, physics, props and the future minimap. `chunks.ts` streams 64 m chunks (LOD 32/16/8 segs, skirts, per-LOD mesh pools, budgeted rebuilds). `props.ts` single InstancedMesh, deterministic per-chunk placement. `sky.ts` gradient dome.
- `src/vehicle` — `cars.ts` roster + stats→params, `physics.ts` arcade raycast `Vehicle`, `carMesh.ts` procedural mesh + instanced wheels.
- `src/store` — Zustand: `settings` (persisted quality), `garage` (persisted car/paint), `hud` (10 Hz snapshot + session flags: ready/paused/resetCount).
- `src/ui` — `hud/`, `screens/`, `Footer.tsx`.

## Conventions
- Game state lives outside React. The engine writes `useHud.setState` at 10 Hz. UI talks to the engine only through stores (for example `requestReset` bumps `resetCount`, which the game subscribes to).
- Avoid per-frame allocation in engine, world and vehicle code. Use module-level scratch `Vector3`/`Quaternion` objects.
- Physics never raycasts meshes. Wheels sample `heightAt` analytically. Local car frame: +Z forward, +X left, +Y up. Steering positive means turning right (negative yaw).
- Car mesh ground plane sits at local y = -0.7 (resting suspension). Wheel mounts are at (±0.78, 0, ±1.25).
- Design tokens are in `src/index.css` (`.glass`, colours, radii). Use Michroma (`font-display`) only for the logo, titles and footer.
- Output style requested by the user: full files for new files and diffs for changes, ≤1 comment line per file.
- Don't run builds locally. The Netlify build is `npm run build` → `dist`.
