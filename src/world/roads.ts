import { clamp, smoothstep } from './noise';

export type RoadKind = 'highway' | 'branch';

export interface RoadSample {
  readonly distance: number;
  readonly shoulder: number;
  readonly kind: RoadKind;
  readonly centerX: number;
  readonly centerZ: number;
  readonly tangentX: number;
  readonly tangentZ: number;
}

const HIGHWAY_WIDTH = 5.5;
const BRANCH_WIDTH = 3.2;
const BRANCH_SHOULDER = 7;

function highwayX(z: number): number {
  return Math.sin(z * 0.0018) * 55 + Math.sin(z * 0.00043 + 1.7) * 24;
}

function highwayDX(z: number): number {
  return Math.cos(z * 0.0018) * 0.099 + Math.cos(z * 0.00043 + 1.7) * 0.0103;
}

function branchZ(index: number): number {
  return -900 + index * 360;
}

function branchX(z: number, index: number): number {
  const start = highwayX(branchZ(index));
  const t = clamp((z - branchZ(index)) / 150, 0, 1);
  return start + (index % 2 ? -1 : 1) * (t * 125 + Math.sin(t * Math.PI) * 18);
}

function branchDX(z: number, index: number): number {
  const t = clamp((z - branchZ(index)) / 150, 0, 1);
  return (index % 2 ? -1 : 1) * (125 + Math.cos(t * Math.PI) * Math.PI * 18) / 150;
}

function choose(best: RoadSample | null, x: number, z: number, cx: number, cz: number, tx: number, tz: number, shoulder: number, kind: RoadKind): RoadSample {
  const distance = Math.hypot(x - cx, z - cz);
  if (best && distance >= best.distance) return best;
  return { distance, shoulder, kind, centerX: cx, centerZ: cz, tangentX: tx, tangentZ: tz };
}

export function roadAt(x: number, z: number): RoadSample | null {
  let best: RoadSample | null = null;
  const hz = z;
  best = choose(best, x, hz, highwayX(hz), hz, highwayDX(hz), 1, HIGHWAY_WIDTH, 'highway');
  for (let i = 0; i < 6; i++) {
    const start = branchZ(i);
    const end = start + 150;
    if (z < start - BRANCH_SHOULDER || z > end + BRANCH_SHOULDER) continue;
    const bz = clamp(z, start, end);
    best = choose(best, x, bz, branchX(bz, i), bz, branchDX(bz, i), 1, BRANCH_WIDTH, 'branch');
  }
  return best && best.distance <= best.shoulder ? best : null;
}

export function roadBlend(x: number, z: number): number {
  const road = roadAt(x, z);
  return road ? 1 - smoothstep(road.shoulder, road.shoulder + 3, road.distance) : 0;
}

export function nearestRoadPoint(x: number, z: number, out: { x: number; z: number; yaw: number }): typeof out {
  const road = roadAt(x, z);
  if (!road) {
    const hz = z;
    out.x = highwayX(hz); out.z = hz; out.yaw = Math.atan2(highwayDX(hz), 1);
    return out;
  }
  out.x = road.centerX; out.z = road.centerZ; out.yaw = Math.atan2(road.tangentX, road.tangentZ);
  return out;
}
