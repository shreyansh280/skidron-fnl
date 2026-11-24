// Instanced forest props: one InstancedMesh, deterministic per-chunk placement, rebuilt on chunk change.
import {
  BufferAttribute, Color, ConeGeometry, CylinderGeometry, InstancedMesh, Matrix4, MeshStandardMaterial,
  Quaternion, Vector3, type BufferGeometry, type Scene,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash2 } from './noise';
import { CHUNK_SIZE } from './chunks';
import { forestDensityAt, heightAt, wetnessAt } from './terrain';

const CAPACITY = 2400;
const PER_CHUNK = 26;

function paint(geo: BufferGeometry, hex: string): BufferGeometry {
  const c = new Color(hex);
  const count = geo.getAttribute('position').count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new BufferAttribute(arr, 3));
  return geo;
}

function treeGeometry(): BufferGeometry {
  const trunk = paint(new CylinderGeometry(0.16, 0.26, 1.8, 6).translate(0, 0.9, 0), '#5a3d26');
  const low = paint(new ConeGeometry(1.5, 2.8, 7).translate(0, 2.7, 0), '#2f5a2a');
  const mid = paint(new ConeGeometry(1.15, 2.3, 7).translate(0, 3.9, 0), '#3b6e31');
  const top = paint(new ConeGeometry(0.7, 1.7, 7).translate(0, 5.0, 0), '#4a7e39');
  const merged = mergeGeometries([trunk, low, mid, top]);
  trunk.dispose(); low.dispose(); mid.dispose(); top.dispose();
  return merged;
}

export class Props {
  readonly mesh: InstancedMesh;
  private ccx = 1e9;
  private ccz = 1e9;
  private radius = -1;
  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly q = new Quaternion();
  private readonly s = new Vector3();
  private readonly up = new Vector3(0, 1, 0);
  private readonly c = new Color();

  constructor(scene: Scene) {
    const mat = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
    this.mesh = new InstancedMesh(treeGeometry(), mat, CAPACITY);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, this.c.setRGB(1, 1, 1));
    scene.add(this.mesh);
  }

  update(px: number, pz: number, radius: number): void {
    const cx = Math.floor(px / CHUNK_SIZE);
    const cz = Math.floor(pz / CHUNK_SIZE);
    if (cx === this.ccx && cz === this.ccz && radius === this.radius) return;
    this.ccx = cx;
    this.ccz = cz;
    this.radius = radius;
    let n = 0;
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        n = this.fillChunk(cx + dx, cz + dz, n);
      }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.computeBoundingSphere();
  }

  private fillChunk(cx: number, cz: number, start: number): number {
    let n = start;
    for (let k = 0; k < PER_CHUNK && n < CAPACITY; k++) {
      const seed = 9000 + k * 7;
      const x = (cx + hash2(cx, cz, seed)) * CHUNK_SIZE;
      const z = (cz + hash2(cx, cz, seed + 1)) * CHUNK_SIZE;
      if (x * x + z * z < 900) continue;
      if (hash2(cx, cz, seed + 2) > forestDensityAt(x, z) * 0.95) continue;
      if (wetnessAt(x, z) > 0.34) continue;
      const h = heightAt(x, z);
      const sx = heightAt(x + 1.5, z) - h;
      const sz = heightAt(x, z + 1.5) - h;
      if (sx * sx + sz * sz > 0.9) continue;
      const sc = 0.75 + hash2(cx, cz, seed + 3) * 0.9;
      this.p.set(x, h - 0.15, z);
      this.q.setFromAxisAngle(this.up, hash2(cx, cz, seed + 4) * Math.PI * 2);
      this.s.set(sc, sc * (0.85 + hash2(cx, cz, seed + 5) * 0.4), sc);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(n, this.m);
      const t = 0.82 + hash2(cx, cz, seed + 6) * 0.3;
      this.mesh.setColorAt(n, this.c.setRGB(t, t * (0.95 + hash2(cx, cz, seed + 7) * 0.1), t * 0.9));
      n++;
    }
    return n;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshStandardMaterial).dispose();
    this.mesh.dispose();
  }
}
