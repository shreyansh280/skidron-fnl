// Car roster (stats 1–10) and stat → physics parameter mapping.
export type CarId = 'dune' | 'trail' | 'frost' | 'coast' | 'neon';
export type Drive = 'awd' | 'rwd' | 'fwd';

export interface CarStats {
  speed: number;
  accel: number;
  grip: number;
  offroad: number;
  weight: number;
}

export interface CarDef {
  id: CarId;
  name: string;
  cls: string;
  stats: CarStats;
  drive: Drive;
  paint: string;
}

export interface CarParams {
  mass: number;
  vmax: number;
  accel: number;
  mu: number;
  offroad: number;
  drive: Drive;
  inertiaX: number;
  inertiaY: number;
  inertiaZ: number;
  drag: number;
}

export const CARS: readonly CarDef[] = [
  { id: 'dune', name: 'Dune Runner', cls: 'Buggy', stats: { speed: 6, accel: 7, grip: 5, offroad: 10, weight: 3 }, drive: 'rwd', paint: '#F2A33A' },
  { id: 'trail', name: 'Trail Hatch', cls: 'Rally', stats: { speed: 7, accel: 8, grip: 8, offroad: 8, weight: 4 }, drive: 'awd', paint: '#1E6BFF' },
  { id: 'frost', name: 'Frost AWD', cls: 'Wagon', stats: { speed: 6, accel: 6, grip: 9, offroad: 7, weight: 6 }, drive: 'awd', paint: '#E8EEF5' },
  { id: 'coast', name: 'Coast GT', cls: 'Tourer', stats: { speed: 9, accel: 6, grip: 7, offroad: 3, weight: 6 }, drive: 'rwd', paint: '#B8893B' },
  { id: 'neon', name: 'Neon Coupe', cls: 'Sport', stats: { speed: 10, accel: 9, grip: 6, offroad: 2, weight: 5 }, drive: 'rwd', paint: '#FF3D7F' },
];

export function getCar(id: CarId): CarDef {
  return CARS.find((c) => c.id === id) ?? CARS[1];
}

export function paramsFor(def: CarDef): CarParams {
  const s = def.stats;
  const mass = 850 + s.weight * 110;
  return {
    mass,
    vmax: 32 + s.speed * 3.6,
    accel: 6 + s.accel * 0.75,
    mu: 1.0 + s.grip * 0.05,
    offroad: s.offroad * 0.045,
    drive: def.drive,
    inertiaX: mass * 1.5,
    inertiaY: mass * 1.7,
    inertiaZ: mass * 0.9,
    drag: 0.32,
  };
}
