// HUD snapshot (written by the engine at 10 Hz) + session flags shared between engine and UI.
import { create } from 'zustand';
import type { CameraMode } from '../engine/camera';
import type { Biome, Surface } from '../world/terrain';

export interface HudSnapshot {
  speedKmh: number;
  gear: string;
  rpm: number;
  boost: number;
  boostActive: boolean;
  boostLocked: boolean;
  surface: Surface;
  biome: Biome;
  fps: number;
  resScale: number;
  camera: CameraMode;
}

export const useHud = create<HudSnapshot>(() => ({
  speedKmh: 0,
  gear: 'N',
  rpm: 900,
  boost: 1,
  boostActive: false,
  boostLocked: false,
  surface: 'dirt',
  biome: 'forest',
  fps: 60,
  resScale: 1,
  camera: 'chase',
}));

interface SessionState {
  ready: boolean;
  paused: boolean;
  resetCount: number;
  setPaused: (paused: boolean) => void;
  togglePause: () => void;
  requestReset: () => void;
}

export const useSession = create<SessionState>((set) => ({
  ready: false,
  paused: false,
  resetCount: 0,
  setPaused: (paused) => set({ paused }),
  togglePause: () => set((s) => ({ paused: !s.paused })),
  requestReset: () => set((s) => ({ resetCount: s.resetCount + 1, paused: false })),
}));
