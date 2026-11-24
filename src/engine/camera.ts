// Camera rig: chase (yaw-smoothed, no positional lag), hood, cinematic orbit; speed-driven FOV.
import { Vector3, type PerspectiveCamera, type Quaternion } from 'three';
import { clamp } from '../world/noise';
import { heightAt } from '../world/terrain';

export type CameraMode = 'chase' | 'hood' | 'cinematic';
const MODES: readonly CameraMode[] = ['chase', 'hood', 'cinematic'];

const _fwd = new Vector3();
const _off = new Vector3();

function wrap(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class CameraRig {
  mode: CameraMode = 'chase';
  private yaw = 0;
  private camY = 0;
  private time = 0;
  private init = false;
  private readonly look = new Vector3();

  constructor(readonly camera: PerspectiveCamera) {}

  cycle(): CameraMode {
    this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length];
    this.init = false;
    return this.mode;
  }

  update(dt: number, carPos: Vector3, carQuat: Quaternion, speed: number, boosting: boolean): void {
    const cam = this.camera;
    _fwd.set(0, 0, 1).applyQuaternion(carQuat);
    const carYaw = Math.atan2(_fwd.x, _fwd.z);
    this.time += dt;
    if (!this.init) {
      this.yaw = carYaw;
      this.camY = carPos.y + 2.2;
      this.init = true;
    }
    this.yaw += wrap(carYaw - this.yaw) * (1 - Math.exp(-dt * 4.5));
    const sn = Math.sin(this.yaw);
    const cs = Math.cos(this.yaw);

    if (this.mode === 'chase') {
      const dist = 6.2 + clamp(speed / 60, 0, 1) * 1.4;
      const x = carPos.x - sn * dist;
      const z = carPos.z - cs * dist;
      const want = Math.max(carPos.y + 2.15, heightAt(x, z) + 1.2);
      this.camY += (want - this.camY) * (1 - Math.exp(-dt * 7));
      cam.position.set(x, Math.max(this.camY, heightAt(x, z) + 0.8), z);
      this.look.set(carPos.x + sn * 3, carPos.y + 0.9, carPos.z + cs * 3);
    } else if (this.mode === 'hood') {
      _off.set(0, 0.62, 0.35).applyQuaternion(carQuat);
      cam.position.copy(carPos).add(_off);
      this.look.copy(cam.position).addScaledVector(_fwd, 12);
    } else {
      const a = this.yaw + Math.PI * 0.7 + Math.sin(this.time * 0.18) * 1.3;
      const dist = 8.5 + Math.sin(this.time * 0.23) * 1.5;
      const x = carPos.x + Math.sin(a) * dist;
      const z = carPos.z + Math.cos(a) * dist;
      cam.position.set(x, Math.max(carPos.y + 1.6 + Math.sin(this.time * 0.3) * 0.8, heightAt(x, z) + 0.8), z);
      this.look.set(carPos.x, carPos.y + 0.6, carPos.z);
    }
    cam.lookAt(this.look);

    const targetFov = (this.mode === 'hood' ? 70 : 60) + clamp(speed / 60, 0, 1) * 14 + (boosting ? 7 : 0);
    const nf = cam.fov + (targetFov - cam.fov) * (1 - Math.exp(-dt * 3));
    if (Math.abs(nf - cam.fov) > 0.01) {
      cam.fov = nf;
      cam.updateProjectionMatrix();
    }
  }
}
