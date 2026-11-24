// Streaming 64 m terrain chunks: 3 LODs with skirts, pooled meshes, budgeted rebuilds.
import { BufferAttribute, BufferGeometry, Color, Mesh, Sphere, Vector3, type Material, type Scene } from 'three';
import { clamp, smoothstep } from './noise';
import { heightAt, tintAt, wetnessAt } from './terrain';

export const CHUNK_SIZE = 64;
const LOD_SEGS = [32, 16, 8] as const;
const SKIRT = 3;

interface LodTemplate {
  segs: number;
  row: number;
  vcount: number;
  index: BufferAttribute;
}

interface Chunk {
  cx: number;
  cz: number;
  lod: number;
  mesh: Mesh;
}

interface PlanItem {
  cx: number;
  cz: number;
  lod: number;
  d: number;
}

const GRASS_A = new Color('#4f7f35');
const GRASS_B = new Color('#86a84a');
const MUD = new Color('#5e4630');
const ROCK = new Color('#8b887c');
const MOSS = new Color('#a2b46a');

function chunkKey(cx: number, cz: number): number {
  return (cx + 32768) * 65536 + (cz + 32768);
}

function edgeIndex(e: number, k: number, n: number): number {
  const row = n + 1;
  if (e === 0) return k;
  if (e === 1) return n * row + k;
  if (e === 2) return k * row;
  return k * row + n;
}

function buildTemplate(n: number): LodTemplate {
  const row = n + 1;
  const grid = row * row;
  const vcount = grid + 4 * row;
  const idx = new Uint16Array(n * n * 6 + 4 * n * 12);
  let p = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * row + i;
      const b = a + row;
      const c = a + 1;
      const d = b + 1;
      idx[p++] = a; idx[p++] = b; idx[p++] = c;
      idx[p++] = c; idx[p++] = b; idx[p++] = d;
    }
  }
  for (let e = 0; e < 4; e++) {
    for (let k = 0; k < n; k++) {
      const g0 = edgeIndex(e, k, n);
      const g1 = edgeIndex(e, k + 1, n);
      const s0 = grid + e * row + k;
      const s1 = s0 + 1;
      idx[p++] = g0; idx[p++] = s0; idx[p++] = g1;
      idx[p++] = g1; idx[p++] = s0; idx[p++] = s1;
      idx[p++] = g0; idx[p++] = g1; idx[p++] = s0;
      idx[p++] = g1; idx[p++] = s1; idx[p++] = s0;
    }
  }
  return { segs: n, row, vcount, index: new BufferAttribute(idx, 1) };
}

export class ChunkManager {
  private readonly templates: LodTemplate[] = LOD_SEGS.map((n) => buildTemplate(n));
  private readonly pools: Mesh[][] = [[], [], []];
  private readonly active = new Map<number, Chunk>();
  private readonly plan: PlanItem[] = [];
  private planHead = 0;
  private readonly heightBuf = new Float32Array((LOD_SEGS[0] + 3) * (LOD_SEGS[0] + 3));
  private ccx = 1e9;
  private ccz = 1e9;
  private dirty = true;
  private readonly allMeshes: Mesh[] = [];

  constructor(private readonly scene: Scene, private readonly material: Material, private radius: number) {}

  setRadius(r: number): void {
    if (r !== this.radius) {
      this.radius = r;
      this.dirty = true;
    }
  }

  get pending(): number {
    return this.plan.length - this.planHead;
  }

  update(px: number, pz: number, budget: number): void {
    const cx = Math.floor(px / CHUNK_SIZE);
    const cz = Math.floor(pz / CHUNK_SIZE);
    if (cx !== this.ccx || cz !== this.ccz || this.dirty) {
      this.ccx = cx;
      this.ccz = cz;
      this.dirty = false;
      this.replan();
    }
    let built = 0;
    while (this.planHead < this.plan.length && built < budget) {
      const it = this.plan[this.planHead++];
      const key = chunkKey(it.cx, it.cz);
      const existing = this.active.get(key);
      if (existing && existing.lod === it.lod) continue;
      const mesh = this.acquire(it.lod);
      this.fill(mesh, it.cx, it.cz, it.lod);
      if (existing) this.release(existing);
      this.active.set(key, { cx: it.cx, cz: it.cz, lod: it.lod, mesh });
      built++;
    }
  }

  buildAll(px: number, pz: number): void {
    this.update(px, pz, 100000);
  }

  private lodFor(d: number): number {
    return d <= 1 ? 0 : d <= 3 ? 1 : 2;
  }

  private replan(): void {
    const R = this.radius;
    for (const [key, ch] of this.active) {
      if (Math.max(Math.abs(ch.cx - this.ccx), Math.abs(ch.cz - this.ccz)) > R) {
        this.release(ch);
        this.active.delete(key);
      }
    }
    this.plan.length = 0;
    this.planHead = 0;
    for (let dz = -R; dz <= R; dz++) {
      for (let dx = -R; dx <= R; dx++) {
        const cx = this.ccx + dx;
        const cz = this.ccz + dz;
        const lod = this.lodFor(Math.max(Math.abs(dx), Math.abs(dz)));
        const ex = this.active.get(chunkKey(cx, cz));
        if (!ex || ex.lod !== lod) this.plan.push({ cx, cz, lod, d: dx * dx + dz * dz });
      }
    }
    this.plan.sort((a, b) => a.d - b.d);
  }

  private acquire(lod: number): Mesh {
    const pooled = this.pools[lod].pop();
    if (pooled) {
      pooled.visible = true;
      return pooled;
    }
    const t = this.templates[lod];
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(t.vcount * 3), 3));
    geo.setAttribute('normal', new BufferAttribute(new Float32Array(t.vcount * 3), 3));
    geo.setAttribute('color', new BufferAttribute(new Float32Array(t.vcount * 3), 3));
    geo.setIndex(t.index);
    geo.boundingSphere = new Sphere(new Vector3(), 1);
    const mesh = new Mesh(geo, this.material);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    this.scene.add(mesh);
    this.allMeshes.push(mesh);
    return mesh;
  }

  private release(ch: Chunk): void {
    ch.mesh.visible = false;
    this.pools[ch.lod].push(ch.mesh);
  }

  private fill(mesh: Mesh, cx: number, cz: number, lod: number): void {
    const t = this.templates[lod];
    const n = t.segs;
    const row = t.row;
    const brow = n + 3;
    const step = CHUNK_SIZE / n;
    const x0 = cx * CHUNK_SIZE;
    const z0 = cz * CHUNK_SIZE;
    const hb = this.heightBuf;
    let minH = 1e9;
    let maxH = -1e9;
    for (let j = 0; j < brow; j++) {
      for (let i = 0; i < brow; i++) {
        const h = heightAt(x0 + (i - 1) * step, z0 + (j - 1) * step);
        hb[j * brow + i] = h;
        if (h < minH) minH = h;
        if (h > maxH) maxH = h;
      }
    }
    const geo = mesh.geometry;
    const posA = geo.getAttribute('position') as BufferAttribute;
    const norA = geo.getAttribute('normal') as BufferAttribute;
    const colA = geo.getAttribute('color') as BufferAttribute;
    const pos = posA.array as Float32Array;
    const nor = norA.array as Float32Array;
    const col = colA.array as Float32Array;
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const v = (j * row + i) * 3;
        const c = (j + 1) * brow + i + 1;
        const h = hb[c];
        let nx = hb[c - 1] - hb[c + 1];
        let ny = 2 * step;
        let nz = hb[c - brow] - hb[c + brow];
        const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
        nx *= inv; ny *= inv; nz *= inv;
        pos[v] = i * step; pos[v + 1] = h; pos[v + 2] = j * step;
        nor[v] = nx; nor[v + 1] = ny; nor[v + 2] = nz;
        const wx = x0 + i * step;
        const wz = z0 + j * step;
        const tint = tintAt(wx, wz);
        let r = GRASS_A.r + (GRASS_B.r - GRASS_A.r) * tint;
        let g = GRASS_A.g + (GRASS_B.g - GRASS_A.g) * tint;
        let b = GRASS_A.b + (GRASS_B.b - GRASS_A.b) * tint;
        const high = smoothstep(14, 30, h) * 0.5;
        r += (MOSS.r - r) * high; g += (MOSS.g - g) * high; b += (MOSS.b - b) * high;
        const mud = smoothstep(0.3, 0.42, wetnessAt(wx, wz));
        r += (MUD.r - r) * mud; g += (MUD.g - g) * mud; b += (MUD.b - b) * mud;
        const rock = smoothstep(0.12, 0.3, 1 - ny);
        r += (ROCK.r - r) * rock; g += (ROCK.g - g) * rock; b += (ROCK.b - b) * rock;
        col[v] = clamp(r, 0, 1); col[v + 1] = clamp(g, 0, 1); col[v + 2] = clamp(b, 0, 1);
      }
    }
    const grid = row * row;
    for (let e = 0; e < 4; e++) {
      for (let k = 0; k <= n; k++) {
        const gi = edgeIndex(e, k, n) * 3;
        const si = (grid + e * row + k) * 3;
        pos[si] = pos[gi]; pos[si + 1] = pos[gi + 1] - SKIRT; pos[si + 2] = pos[gi + 2];
        nor[si] = nor[gi]; nor[si + 1] = nor[gi + 1]; nor[si + 2] = nor[gi + 2];
        col[si] = col[gi]; col[si + 1] = col[gi + 1]; col[si + 2] = col[gi + 2];
      }
    }
    posA.needsUpdate = true;
    norA.needsUpdate = true;
    colA.needsUpdate = true;
    const half = CHUNK_SIZE / 2;
    const hh = (maxH - minH) / 2 + SKIRT;
    const bs = geo.boundingSphere;
    if (bs) {
      bs.center.set(half, (minH + maxH) / 2, half);
      bs.radius = Math.sqrt(half * half * 2 + hh * hh);
    }
    mesh.position.set(x0, 0, z0);
    mesh.updateMatrix();
    mesh.updateMatrixWorld();
  }

  dispose(): void {
    for (const m of this.allMeshes) {
      this.scene.remove(m);
      m.geometry.dispose();
    }
    this.allMeshes.length = 0;
    this.active.clear();
  }
}
