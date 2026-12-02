import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Group, InstancedMesh, Matrix4,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PointLight, Quaternion, RepeatWrapping, SRGBColorSpace,
  Vector3, type Scene,
} from 'three';
import { hash2, smoothstep } from './noise';

export type PoiKind = 'town' | 'cabin' | 'camp' | 'diner';
export interface PoiSite { readonly kind: PoiKind; readonly x: number; readonly z: number; readonly radius: number; readonly seed: number; }
export interface PoiCollider { readonly x: number; readonly z: number; readonly radius?: number; readonly halfX?: number; readonly halfZ?: number; }

const TOWN: PoiSite = { kind: 'town', x: 23.8, z: 0, radius: 190, seed: 4101 };
const SITES: readonly PoiSite[] = [TOWN, { kind: 'cabin', x: -210, z: 420, radius: 46, seed: 4102 }, { kind: 'camp', x: 260, z: -310, radius: 38, seed: 4103 }, { kind: 'diner', x: -125, z: -720, radius: 48, seed: 4104 }];

const activeColliders: PoiCollider[] = [];
const colliderCells = new Map<string, PoiCollider[]>();
const CELL = 32;

function cell(x: number, z: number): string { return `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`; }
function addCollider(collider: PoiCollider): void {
  activeColliders.push(collider);
  const key = cell(collider.x, collider.z); const list = colliderCells.get(key);
  if (list) list.push(collider); else colliderCells.set(key, [collider]);
}

function atlas(): CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.fillStyle = '#101522'; ctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 4; row++) for (let col = 0; col < 8; col++) {
    ctx.fillStyle = row === 0 ? '#fff4bb' : row === 1 ? '#ffd77a' : row === 2 ? '#a8d5ff' : '#ff9b68';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 8; ctx.fillRect(col * 32 + 9, row * 64 + 22, 14, 20); ctx.shadowBlur = 0;
  }
  const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; texture.wrapS = RepeatWrapping; texture.wrapT = RepeatWrapping; return texture;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number): BufferGeometry { return new BoxGeometry(w, h, d).translate(x, y + 0.2, z); }
function merge(parts: BufferGeometry[]): BufferGeometry {
  const positions: number[] = []; const normals: number[] = [];
  for (const part of parts) { const p = part.getAttribute('position'); const n = part.getAttribute('normal'); for (let i = 0; i < p.count * 3; i++) { positions.push((p.array as ArrayLike<number>)[i]); normals.push((n.array as ArrayLike<number>)[i]); } part.dispose(); }
  const geometry = new BufferGeometry(); geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3)); geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3)); return geometry;
}

function building(x: number, z: number, w: number, h: number, d: number, color: string): BufferGeometry {
  const geometry = box(w, h, d, x, h * 0.5, z); geometry.userData.color = color; return geometry;
}

export function poiSites(): readonly PoiSite[] { return SITES; }

export function poiPadAt(x: number, z: number): number {
  let value = 0; let weight = 0;
  for (const site of SITES) { const d = Math.hypot(x - site.x, z - site.z); const w = 1 - smoothstep(site.radius * 0.45, site.radius, d); if (w > 0) { const h = site.kind === 'town' ? 4.2 : site.kind === 'cabin' ? 2.1 : 2.6; value += h * w; weight += w; } }
  return weight > 0 ? value / weight : 0;
}

export function colliderAt(x: number, z: number): PoiCollider | null {
  const found = colliderCells.get(cell(x, z)); if (!found) return null;
  for (const c of found) { const dx = Math.abs(x - c.x); const dz = Math.abs(z - c.z); if (c.radius !== undefined ? dx * dx + dz * dz < c.radius * c.radius : dx < (c.halfX ?? 0) && dz < (c.halfZ ?? 0)) return c; }
  return null;
}

export class POIs {
  readonly root = new Group();
  private readonly townNear: Mesh;
  private readonly townFar: Mesh;
  private readonly lamps: InstancedMesh;
  private readonly fences: InstancedMesh;
  private readonly windows: Mesh;
  private readonly cozy: Mesh;
  private readonly fire: PointLight;
  private readonly fireMaterial: MeshBasicMaterial;
  private readonly _m = new Matrix4(); private readonly _p = new Vector3(); private readonly _s = new Vector3(1, 1, 1);

  constructor(scene: Scene) {
    const warm = new MeshStandardMaterial({ color: '#c17b50', roughness: 0.82 });
    const townParts: BufferGeometry[] = []; const farParts: BufferGeometry[] = [];
    for (let i = 0; i < 40; i++) {
      const row = Math.floor(i / 8); const col = i % 8; const x = TOWN.x + (col - 3.5) * 28; const z = TOWN.z + (row - 2) * 28;
      const type = i % 4; const h = type === 2 ? 18 : type === 3 ? 12 : 7 + (i % 3) * 1.5; const w = type === 1 ? 13 : 16; const d = type === 3 ? 13 : 15;
      townParts.push(building(x, z, w, h, d, type === 1 ? '#d39a63' : type === 2 ? '#8d6870' : '#b87956'));
      farParts.push(box(w, Math.min(h, 10), d, x, Math.min(h, 10) * 0.5, z));
      addCollider({ x, z, halfX: w * 0.52, halfZ: d * 0.52 });
    }
    townParts.push(box(11, 22, 11, TOWN.x, 11, TOWN.z - 38)); addCollider({ x: TOWN.x, z: TOWN.z - 38, halfX: 7, halfZ: 7 });
    this.townNear = new Mesh(merge(townParts), warm); this.townFar = new Mesh(merge(farParts), new MeshStandardMaterial({ color: '#95705f', roughness: 1 }));
    this.root.add(this.townNear, this.townFar);
    const lampGeo = new CylinderGeometry(0.09, 0.13, 3.8, 6).translate(0, 1.9, 0); this.lamps = new InstancedMesh(lampGeo, new MeshStandardMaterial({ color: '#25252a', roughness: 0.65 }), 64);
    for (let i = 0; i < 32; i++) { this._p.set(TOWN.x + (i % 8 - 3.5) * 28 + 8, 0, TOWN.z + (Math.floor(i / 8) - 1.5) * 28 + 8); this._m.compose(this._p, new Quaternion(), this._s); this.lamps.setMatrixAt(i, this._m); } this.lamps.count = 32; this.root.add(this.lamps);
    const fenceGeo = new BoxGeometry(0.18, 1.1, 3); this.fences = new InstancedMesh(fenceGeo, new MeshStandardMaterial({ color: '#8f6448', roughness: 0.95 }), 48); this.fences.count = 0; this.root.add(this.fences);
    this.windows = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: atlas(), transparent: true })); this.windows.visible = false; this.root.add(this.windows);
    const cozyParts = [box(8, 5, 6, -210, 2.5, 420), box(12, 0.45, 3, -203, 0.3, 428), box(16, 0.35, 6, -125, 0.3, -720), box(7, 2.5, 4, 260, 1.25, -310)];
    this.cozy = new Mesh(merge(cozyParts), new MeshStandardMaterial({ color: '#b77752', roughness: 0.78 })); this.root.add(this.cozy);
    this.fireMaterial = new MeshBasicMaterial({ color: '#ff9e45' }); const fireMesh = new Mesh(new CylinderGeometry(0.55, 0.7, 0.5, 8), this.fireMaterial); fireMesh.position.set(260, 0.25, -310); this.root.add(fireMesh);
    this.fire = new PointLight('#ff9c46', 0, 18, 2); this.fire.position.set(260, 2, -310); this.root.add(this.fire);
    this.root.visible = false; scene.add(this.root);
  }

  update(px: number, pz: number): void {
    const dTown = Math.hypot(px - TOWN.x, pz - TOWN.z); this.root.visible = dTown < 600;
    this.townNear.visible = dTown < 250; this.townFar.visible = !this.townNear.visible && dTown < 600;
    const nearCamp = Math.hypot(px - 260, pz + 310) < 42; this.fire.intensity = nearCamp ? 1.7 + Math.sin(performance.now() * 0.012) * 0.35 : 0; this.fireMaterial.opacity = nearCamp ? 1 : 0.35;
  }

  dispose(): void { this.root.removeFromParent(); this.root.traverse((object) => { const mesh = object as Mesh; if (mesh.geometry) mesh.geometry.dispose(); if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose()); else if (mesh.material) mesh.material.dispose(); }); }
}
