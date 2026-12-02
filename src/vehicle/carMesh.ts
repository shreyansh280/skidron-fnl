// Procedural Trail Hatch mesh (merged, 5 materials) + instanced wheels; syncs to interpolated physics pose.
import {
  BoxGeometry, CylinderGeometry, ExtrudeGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  Quaternion, Shape, Vector3, type BufferGeometry, type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CarDef } from './cars';
import { WHEEL_RADIUS, type Vehicle } from './physics';

const GROUND = -0.7;
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);

function ni(g: BufferGeometry): BufferGeometry {
  if (!g.index) return g;
  const out = g.toNonIndexed();
  g.dispose();
  return out;
}

function box(w: number, h: number, l: number, x: number, y: number, z: number): BufferGeometry {
  return ni(new BoxGeometry(w, h, l).translate(x, y + GROUND, z));
}

function profile(pts: ReadonlyArray<readonly [number, number]>, width: number, bevel: number): BufferGeometry {
  const s = new Shape();
  s.moveTo(pts[0][0], pts[0][1] + GROUND);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1] + GROUND);
  s.closePath();
  const depth = width - bevel * 2;
  const g = new ExtrudeGeometry(s, {
    depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 4,
  });
  g.rotateY(-Math.PI / 2);
  g.translate(depth / 2, 0, 0);
  return ni(g);
}

function merge(parts: BufferGeometry[]): BufferGeometry {
  const g = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return g;
}

function hatchBody(): BufferGeometry[] {
  const paint = merge([
    profile([[-2.0, 0.34], [-2.06, 0.78], [-1.92, 0.99], [1.0, 0.99], [1.95, 0.83], [2.06, 0.56], [2.0, 0.34]], 1.76, 0.05),
    box(1.5, 0.06, 1.98, 0, 1.415, -0.64),
    box(1.56, 0.05, 0.36, 0, 1.47, -1.74),
    box(0.06, 0.1, 0.12, 0.6, 1.42, -1.72),
    box(0.06, 0.1, 0.12, -0.6, 1.42, -1.72),
  ]);
  const glass = profile([[-1.9, 0.98], [-1.67, 1.39], [0.33, 1.41], [1.04, 0.98]], 1.58, 0);
  const trim = merge([
    box(0.14, 0.17, 0.98, 0.86, 0.72, 1.25), box(0.14, 0.17, 0.98, -0.86, 0.72, 1.25),
    box(0.14, 0.17, 0.98, 0.86, 0.72, -1.25), box(0.14, 0.17, 0.98, -0.86, 0.72, -1.25),
    box(0.08, 0.12, 1.36, 0.88, 0.4, 0), box(0.08, 0.12, 1.36, -0.88, 0.4, 0),
    box(1.82, 0.18, 0.16, 0, 0.42, 2.03), box(1.82, 0.2, 0.16, 0, 0.44, -2.03),
    box(1.2, 0.05, 0.9, 0, 0.3, 1.6), box(0.6, 0.1, 0.05, 0, 0.62, 2.08),
  ]);
  const head = merge([box(0.36, 0.11, 0.06, 0.56, 0.72, 2.0), box(0.36, 0.11, 0.06, -0.56, 0.72, 2.0)]);
  const tail = merge([box(0.32, 0.1, 0.05, 0.62, 0.86, -2.07), box(0.32, 0.1, 0.05, -0.62, 0.86, -2.07)]);
  return [paint, glass, trim, head, tail];
}

function wheelGeometry(): BufferGeometry {
  const tire = ni(new CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.26, 20, 1).rotateZ(Math.PI / 2));
  const spokes: BufferGeometry[] = [ni(new CylinderGeometry(0.08, 0.08, 0.28, 10).rotateZ(Math.PI / 2))];
  for (let i = 0; i < 5; i++) spokes.push(ni(new BoxGeometry(0.27, 0.42, 0.06).rotateX((i / 5) * Math.PI)));
  spokes.push(ni(new CylinderGeometry(0.22, 0.22, 0.265, 16, 1, true).rotateZ(Math.PI / 2)));
  const rim = merge(spokes);
  const g = mergeGeometries([tire, rim], true);
  tire.dispose();
  rim.dispose();
  return g;
}

export class CarView {
  readonly root = new Group();
  readonly wheels: InstancedMesh;
  readonly paint: MeshPhysicalMaterial;
  private readonly body: Mesh;
  private readonly materials: Material[];
  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly q = new Quaternion();
  private readonly qs = new Quaternion();
  private readonly one = new Vector3(1, 1, 1);

  constructor(def: CarDef, paint: string | null) {
    this.paint = new MeshPhysicalMaterial({ color: paint ?? def.paint, metalness: 0.2, roughness: 0.28, clearcoat: 0.65, clearcoatRoughness: 0.16 });
    const glass = new MeshStandardMaterial({ color: '#18212c', metalness: 0.4, roughness: 0.12 });
    const trim = new MeshStandardMaterial({ color: '#16181c', roughness: 0.75 });
    const head = new MeshStandardMaterial({ color: '#ffffff', emissive: '#fff4dc', emissiveIntensity: 1.6 });
    const tail = new MeshStandardMaterial({ color: '#5a0a0a', emissive: '#ff2a2a', emissiveIntensity: 1.2 });
    const tireMat = new MeshStandardMaterial({ color: '#141416', roughness: 0.92 });
    const rimMat = new MeshStandardMaterial({ color: '#c9ced6', metalness: 0.6, roughness: 0.35 });
    this.materials = [this.paint, glass, trim, head, tail, tireMat, rimMat];

    const parts = hatchBody();
    const bodyGeo = mergeGeometries(parts, true);
    for (const p of parts) p.dispose();
    this.body = new Mesh(bodyGeo, [this.paint, glass, trim, head, tail]);
    this.body.castShadow = true;
    this.body.receiveShadow = true;
    this.root.add(this.body);

    this.wheels = new InstancedMesh(wheelGeometry(), [tireMat, rimMat], 4);
    this.wheels.castShadow = true;
    this.wheels.frustumCulled = false;
  }

  setPaint(hex: string): void {
    this.paint.color.set(hex);
  }

  update(v: Vehicle, alpha: number): void {
    this.root.position.lerpVectors(v.prevPos, v.pos, alpha);
    this.root.quaternion.slerpQuaternions(v.prevQuat, v.quat, alpha);
    this.root.updateMatrixWorld();
    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i];
      this.p.set(w.offset.x, -(w.dist - WHEEL_RADIUS), w.offset.z);
      this.qs.setFromAxisAngle(Y, w.front ? -v.steer : 0);
      this.q.setFromAxisAngle(X, w.spin % (Math.PI * 2));
      this.qs.multiply(this.q);
      this.m.compose(this.p, this.qs, this.one).premultiply(this.root.matrixWorld);
      this.wheels.setMatrixAt(i, this.m);
    }
    this.wheels.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.wheels.removeFromParent();
    this.body.geometry.dispose();
    this.wheels.geometry.dispose();
    this.wheels.dispose();
    for (const m of this.materials) m.dispose();
  }
}
