// Persisted user settings (quality preset).
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { QualityPreset } from '../engine/quality';

interface SettingsState {
  quality: QualityPreset;
  setQuality: (q: QualityPreset) => void;
}

export const useSettings = create<SettingsState>()(
  persist((set) => ({ quality: 'medium', setQuality: (quality) => set({ quality }) }), { name: 'apex-settings' }),
);
