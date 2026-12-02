// Pure seeded world sampling (heightAt / biomeAt / surfaceAt) shared by terrain, physics, props and minimap.
import { Simplex2, lerp, smoothstep } from './noise';
import { roadAt, roadBlend } from './roads';

export const WORLD_SEED = 20251;

export type Biome = 'forest' | 'desert' | 'snow' | 'coast' | 'meadow';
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

export const BIOME_LABEL: Readonly<Record<Biome, string>> = {
  forest: 'Whisperpine Forest', desert: 'Redglass Canyon', snow: 'Frostline Pass', coast: 'Tideglass Coast', meadow: 'Highwind Meadows',
};

const nMacro = new Simplex2(WORLD_SEED);
const nHills = new Simplex2(WORLD_SEED + 11);
const nDetail = new Simplex2(WORLD_SEED + 23);
const nWet = new Simplex2(WORLD_SEED + 37);
const nTint = new Simplex2(WORLD_SEED + 41);
const nForest = new Simplex2(WORLD_SEED + 53);
const nBiome = new Simplex2(WORLD_SEED + 67);

const SEA_LEVEL = -2;

export function biomeWeights(x: number, z: number): Readonly<Record<Biome, number>> {
  const a = nBiome.noise(x * 0.00055, z * 0.00055) * 0.5 + 0.5;
  const b = nMacro.noise(x * 0.00042 + 8, z * 0.00042 - 4) * 0.5 + 0.5;
  const raw = [a, b, 1 - a, 1 - b, 0.5 + (a - b) * 0.5];
  const values = raw.map((v, i) => Math.max(0.02, v * (i === 1 ? 0.8 : 1))) as number[];
  const total = values.reduce((sum, v) => sum + v, 0);
  return { forest: values[0] / total, desert: values[1] / total, snow: values[2] / total, coast: values[3] / total, meadow: values[4] / total };
}

function baseHeightAt(x: number, z: number): number {
  const macro = nMacro.fbm(x * 0.0011, z * 0.0011, 3);
  const hilly = smoothstep(-0.35, 0.45, macro);
  const hills = nHills.fbm(x * 0.004, z * 0.004, 4);
  const detail = nDetail.noise(x * 0.035, z * 0.035);
  const w = biomeWeights(x, z);
  const forest = macro * 26 + hills * (4 + 14 * hilly);
  const desert = Math.abs(nHills.fbm(x * 0.0022, z * 0.0022, 3)) * 10 + macro * 8;
  const snow = hills * 24 + macro * 14;
  const coast = macro * 9 + hills * 3 - 5;
  const meadow = hills * 9 + macro * 10;
  return (forest * w.forest + desert * w.desert + snow * w.snow + coast * w.coast + meadow * w.meadow) + detail * 0.45;
}

export function heightAt(x: number, z: number): number {
  const base = baseHeightAt(x, z);
  const road = roadAt(x, z);
  if (!road) return base;
  const blend = roadBlend(x, z);
  const shoulder = road.distance <= road.shoulder ? baseHeightAt(road.centerX, road.centerZ) : base;
  return lerp(base, shoulder - (road.kind === 'highway' ? 0.08 : 0.04), blend);
}

export function biomeAt(x: number, z: number): Biome {
  const w = biomeWeights(x, z);
  let best: Biome = 'forest';
  let value = w.forest;
  for (const biome of ['desert', 'snow', 'coast', 'meadow'] as const) {
    if (w[biome] > value) { best = biome; value = w[biome]; }
  }
  return best;
}

export function wetnessAt(x: number, z: number): number {
  return nWet.fbm(x * 0.008, z * 0.008, 2);
}

export function surfaceAt(x: number, z: number): Surface {
  const road = roadAt(x, z);
  if (road && road.distance <= road.shoulder * 0.72) return road.kind === 'highway' ? 'asphalt' : 'dirt';
  const biome = biomeAt(x, z);
  if (biome === 'coast' && heightAt(x, z) < SEA_LEVEL + 1.8) return 'sand';
  if (biome === 'snow') return 'snow';
  return wetnessAt(x, z) > 0.38 ? 'mud' : biome === 'desert' ? 'sand' : 'dirt';
}

export function tintAt(x: number, z: number): number {
  return nTint.noise(x * 0.02, z * 0.02) * 0.5 + 0.5;
}

export function forestDensityAt(x: number, z: number): number {
  const biome = biomeAt(x, z);
  return (nForest.fbm(x * 0.003, z * 0.003, 2) * 0.5 + 0.5) * (biome === 'forest' ? 1 : biome === 'meadow' ? 0.35 : 0.08);
}

export function seaLevel(): number { return SEA_LEVEL; }
