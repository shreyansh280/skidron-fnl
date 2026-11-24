// Persisted garage selection: active car + paint.
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { CarId } from '../vehicle/cars';

interface GarageState {
  carId: CarId;
  paint: string | null;
  setCar: (carId: CarId) => void;
  setPaint: (paint: string | null) => void;
}

export const useGarage = create<GarageState>()(
  persist(
    (set) => ({ carId: 'trail', paint: null, setCar: (carId) => set({ carId, paint: null }), setPaint: (paint) => set({ paint }) }),
    { name: 'apex-garage' },
  ),
);
