// Instanced forest props: one InstancedMesh, deterministic per-chunk placement, rebuilt on chunk change.
import {
  BoxGeometry, BufferAttribute, Color, ConeGeometry, CylinderGeometry, InstancedMesh, Matrix4, MeshStandardMaterial,
  Quaternion, Vector3, type BufferGeometry, type Scene,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash2 } from './noise';
import { CHUNK_SIZE } from './chunks';
import { biomeAt, forestDensityAt, heightAt, wetnessAt } from './terrain';

const CAPACITY = 2400;
const PER_CHUNK = 26;
const LANDMARK_CAPACITY = 96;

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

function landmarkGeometry(kind: 'viewpoint' | 'arch' | 'bridge'): BufferGeometry {
  if (kind === 'viewpoint') return new CylinderGeometry(2.6, 3.2, 1.4, 8).translate(0, 0.7, 0);
  if (kind === 'arch') {
    const left = new CylinderGeometry(1.3, 1.6, 6, 7).translate(-2.1, 3, 0);
    const right = new CylinderGeometry(1.3, 1.6, 6, 7).translate(2.1, 3, 0);
    const top = new BoxGeometry(5.3, 1.5, 2.5).translate(0, 5.6, 0);
    const merged = mergeGeometries([left, right, top]);
    left.dispose(); right.dispose(); top.dispose();
    return merged;
  }
  return new BoxGeometry(9, 0.8, 3.2).translate(0, 1.7, 0);
}

export class Props {
  readonly mesh: InstancedMesh;
  private readonly landmarks: InstancedMesh[];
  private ccx = 1e9;
  private ccz = 1e9;
  private radius = -1;
  private grass = true;
  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly q = new Quaternion();
  private readonly s = new Vector3();
  private readonly up = new Vector3(0, 1, 0);
  private readonly c = new Color();

  constructor(scene: Scene) {
    const mat = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = { value: 0 };
      shader.vertexShader = `uniform float uWindTime;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.x += sin(uWindTime + instanceMatrix[3].x * 0.2) * 0.035 * transformed.y; transformed.z += cos(uWindTime * 0.8 + instanceMatrix[3].z * 0.18) * 0.025 * transformed.y;');
      (mat.userData as { wind?: { value: number } }).wind = shader.uniforms.uWindTime;
    };
    this.mesh = new InstancedMesh(treeGeometry(), mat, CAPACITY);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, this.c.setRGB(1, 1, 1));
    scene.add(this.mesh);
    this.landmarks = (['viewpoint', 'arch', 'bridge'] as const).map((kind) => {
      const landmark = new InstancedMesh(landmarkGeometry(kind), new MeshStandardMaterial({ color: kind === 'bridge' ? '#66584c' : '#77756d', roughness: 0.95, flatShading: true }), LANDMARK_CAPACITY);
      landmark.castShadow = true; landmark.receiveShadow = true; landmark.count = 0; scene.add(landmark); return landmark;
    });
  }

  setGrass(enabled: boolean): void {
    if (enabled !== this.grass) { this.grass = enabled; this.ccx = 1e9; }
  }

  update(px: number, pz: number, radius: number): void {
    const cx = Math.floor(px / CHUNK_SIZE);
    const cz = Math.floor(pz / CHUNK_SIZE);
    if (cx === this.ccx && cz === this.ccz && radius === this.radius) return;
    this.ccx = cx;
    this.ccz = cz;
    this.radius = radius;
    let n = 0;
    const landmarkCounts = [0, 0, 0];
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        n = this.fillChunk(cx + dx, cz + dz, n);
        this.fillLandmarks(cx + dx, cz + dz, landmarkCounts);
      }
    }
    this.mesh.count = n;
    for (let i = 0; i < this.landmarks.length; i++) { this.landmarks[i].count = landmarkCounts[i]; this.landmarks[i].instanceMatrix.needsUpdate = true; this.landmarks[i].computeBoundingSphere(); }
    const wind = (this.mesh.material as MeshStandardMaterial).userData.wind as { value: number } | undefined;
    if (wind) wind.value = performance.now() * 0.001;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.computeBoundingSphere();
  }

  private fillLandmarks(cx: number, cz: number, counts: number[]): void {
    const seed = 12000 + ((cx * 92821 + cz * 68917) | 0);
    const kind = Math.abs(seed) % 3;
    const x = (cx + hash2(cx, cz, seed)) * CHUNK_SIZE;
    const z = (cz + hash2(cx, cz, seed + 1)) * CHUNK_SIZE;
    if (x * x + z * z < 1600 || counts[kind] >= LANDMARK_CAPACITY || biomeAt(x, z) === 'snow') return;
    const h = heightAt(x, z);
    this.p.set(x, h, z); this.q.setFromAxisAngle(this.up, hash2(cx, cz, seed + 2) * Math.PI * 2);
    const scale = kind === 2 ? 1.2 : 0.8 + hash2(cx, cz, seed + 3) * 0.6;
    this.s.set(scale, scale, scale); this.m.compose(this.p, this.q, this.s);
    this.landmarks[kind].setMatrixAt(counts[kind]++, this.m);
  }

  private fillChunk(cx: number, cz: number, start: number): number {
    let n = start;
    for (let k = 0; k < PER_CHUNK && n < CAPACITY; k++) {
      if (!this.grass && k % 4 === 0) continue;
      const seed = 9000 + k * 7;
      const x = (cx + hash2(cx, cz, seed)) * CHUNK_SIZE;
      const z = (cz + hash2(cx, cz, seed + 1)) * CHUNK_SIZE;
      if (x * x + z * z < 900) continue;
      if (hash2(cx, cz, seed + 2) > forestDensityAt(x, z) * 0.95) continue;
      if (wetnessAt(x, z) > 0.34) continue;
      if (biomeAt(x, z) === 'desert' || biomeAt(x, z) === 'snow' || biomeAt(x, z) === 'coast') continue;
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
    for (const landmark of this.landmarks) { landmark.removeFromParent(); landmark.geometry.dispose(); (landmark.material as MeshStandardMaterial).dispose(); landmark.dispose(); }
  }
}
