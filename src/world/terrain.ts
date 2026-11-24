// Pure seeded world sampling (heightAt / biomeAt / surfaceAt) shared by terrain, physics, props and minimap.
import { Simplex2, smoothstep } from './noise';

export const WORLD_SEED = 20251;

export type Biome = 'desert' | 'forest' | 'snow' | 'coast' | 'city';
export type Surface = 'asphalt' | 'dirt' | 'sand' | 'mud' | 'snow';

export const SURFACE_GRIP: Readonly<Record<Surface, number>> = {
  asphalt: 1.0,
  dirt: 0.75,
  sand: 0.6,
  mud: 0.55,
  snow: 0.4,
};

export const SURFACE_ROLL: Readonly<Record<Surface, number>> = {
  asphalt: 0.004,
  dirt: 0.014,
  sand: 0.05,
  mud: 0.06,
  snow: 0.02,
};

export const SURFACE_LABEL: Readonly<Record<Surface, string>> = {
  asphalt: 'Asphalt',
  dirt: 'Dirt',
  sand: 'Sand',
  mud: 'Mud',
  snow: 'Snow',
};

const nMacro = new Simplex2(WORLD_SEED);
const nHills = new Simplex2(WORLD_SEED + 11);
const nDetail = new Simplex2(WORLD_SEED + 23);
const nWet = new Simplex2(WORLD_SEED + 37);
const nTint = new Simplex2(WORLD_SEED + 41);
const nForest = new Simplex2(WORLD_SEED + 53);

export function heightAt(x: number, z: number): number {
  const macro = nMacro.fbm(x * 0.0011, z * 0.0011, 3);
  const hilly = smoothstep(-0.35, 0.45, macro);
  const hills = nHills.fbm(x * 0.004, z * 0.004, 4);
  const detail = nDetail.noise(x * 0.035, z * 0.035);
  return macro * 26 + hills * (4 + 14 * hilly) + detail * 0.45;
}

export function biomeAt(_x: number, _z: number): Biome {
  return 'forest';
}

export function wetnessAt(x: number, z: number): number {
  return nWet.fbm(x * 0.008, z * 0.008, 2);
}

export function surfaceAt(x: number, z: number): Surface {
  return wetnessAt(x, z) > 0.38 ? 'mud' : 'dirt';
}

export function tintAt(x: number, z: number): number {
  return nTint.noise(x * 0.02, z * 0.02) * 0.5 + 0.5;
}

export function forestDensityAt(x: number, z: number): number {
  return nForest.fbm(x * 0.003, z * 0.003, 2) * 0.5 + 0.5;
}
