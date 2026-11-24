// Arcade raycast vehicle: 4 analytic rays vs heightAt, spring-damper, per-surface grip, auto gearbox, boost.
import { Quaternion, Vector3 } from 'three';
import type { InputState } from '../engine/input';
import { clamp, lerp, smoothstep } from '../world/noise';
import { SURFACE_GRIP, SURFACE_ROLL, heightAt, surfaceAt, type Surface } from '../world/terrain';
import type { CarParams } from './cars';

const G = 9.81;
export const GEAR_RATIOS = [3.3, 2.15, 1.6, 1.25, 1.0, 0.82] as const;
export const IDLE_RPM = 900;
export const REDLINE_RPM = 7200;
export const WHEEL_RADIUS = 0.34;
export const SUSP_REST = 0.45;
const REVERSE_MAX = 12;

export interface Wheel {
  readonly offset: Vector3;
  readonly front: boolean;
  compression: number;
  dist: number;
  contact: boolean;
  spin: number;
  spinVel: number;
  slip: number;
  surface: Surface;
}

const Y = new Vector3(0, 1, 0);
const _up = new Vector3();
const _fwd = new Vector3();
const _mount = new Vector3();
const _n = new Vector3();
const _wf = new Vector3();
const _ws = new Vector3();
const _r = new Vector3();
const _vp = new Vector3();
const _f = new Vector3();
const _app = new Vector3();
const _cp = new Vector3();
const _force = new Vector3();
const _torque = new Vector3();
const _tmp = new Vector3();
const _q = new Quaternion();
const _qi = new Quaternion();

export function groundNormal(x: number, z: number, out: Vector3): Vector3 {
  const e = 0.6;
  return out.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e)).normalize();
}

export class Vehicle {
  readonly pos = new Vector3();
  readonly prevPos = new Vector3();
  readonly vel = new Vector3();
  readonly quat = new Quaternion();
  readonly prevQuat = new Quaternion();
  readonly angVel = new Vector3();
  readonly wheels: Wheel[];
  params: CarParams;
  steer = 0;
  gear = 1;
  rpm = IDLE_RPM;
  boost = 1;
  boostLocked = false;
  boosting = false;
  speed = 0;
  grounded = 0;
  slip = 0;
  surface: Surface = 'dirt';
  flippedTime = 0;
  private boostCooldown = 0;
  private shiftTimer = 0;
  private k = 0;
  private c = 0;

  constructor(params: CarParams, halfTrack = 0.78, halfBase = 1.25) {
    this.params = params;
    const mk = (x: number, z: number, front: boolean): Wheel => ({
      offset: new Vector3(x, 0, z), front, compression: 0, dist: SUSP_REST + WHEEL_RADIUS,
      contact: false, spin: 0, spinVel: 0, slip: 0, surface: 'dirt',
    });
    this.wheels = [mk(halfTrack, halfBase, true), mk(-halfTrack, halfBase, true), mk(halfTrack, -halfBase, false), mk(-halfTrack, -halfBase, false)];
    this.setParams(params);
  }

  setParams(p: CarParams): void {
    this.params = p;
    const mw = p.mass / 4;
    const w = 2 * Math.PI * 1.7;
    this.k = mw * w * w;
    this.c = 2 * 0.38 * Math.sqrt(this.k * mw);
  }

  get yaw(): number {
    _fwd.set(0, 0, 1).applyQuaternion(this.quat);
    return Math.atan2(_fwd.x, _fwd.z);
  }

  placeAt(x: number, z: number, yaw: number): void {
    this.pos.set(x, heightAt(x, z) + 0.9, z);
    this.quat.setFromAxisAngle(Y, yaw);
    this.vel.set(0, 0, 0);
    this.angVel.set(0, 0, 0);
    this.prevPos.copy(this.pos);
    this.prevQuat.copy(this.quat);
    this.steer = 0;
    this.gear = 1;
    this.rpm = IDLE_RPM;
    this.flippedTime = 0;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      w.compression = 0;
      w.dist = SUSP_REST + WHEEL_RADIUS;
      w.spinVel = 0;
    }
  }

  private addForceAt(f: Vector3, point: Vector3): void {
    _force.add(f);
    _r.subVectors(point, this.pos);
    _tmp.crossVectors(_r, f);
    _torque.add(_tmp);
  }

  step(dt: number, input: InputState): void {
    const p = this.params;
    const m = p.mass;
    this.prevPos.copy(this.pos);
    this.prevQuat.copy(this.quat);
    _up.set(0, 1, 0).applyQuaternion(this.quat);
    _fwd.set(0, 0, 1).applyQuaternion(this.quat);
    const fwdSpeed = this.vel.dot(_fwd);
    const absV = Math.abs(fwdSpeed);
    this.speed = fwdSpeed;

    const steerLimit = lerp(0.6, 0.12, smoothstep(0, 48, absV));
    const target = input.steer * steerLimit;
    const rate = (Math.abs(target) < Math.abs(this.steer) ? 3.2 : 2.2) * dt;
    this.steer += clamp(target - this.steer, -rate, rate);

    if (this.gear > 0) {
      if (input.brake > 0.1 && input.throttle < 0.1 && fwdSpeed < 0.8) this.gear = -1;
    } else if (input.throttle > 0.1 && fwdSpeed > -0.8) {
      this.gear = 1;
    }
    const driveIn = this.gear > 0 ? input.throttle : input.brake;
    const brakeIn = this.gear > 0 ? input.brake : input.throttle;

    if (!this.boostLocked && this.boost > 0 && input.boost && this.grounded > 0 && this.gear > 0) {
      this.boosting = true;
      this.boost = Math.max(0, this.boost - dt * 0.32);
      this.boostCooldown = 1.2;
      if (this.boost <= 0) this.boostLocked = true;
    } else {
      this.boosting = false;
      this.boostCooldown -= dt;
      if (this.boostCooldown <= 0) this.boost = Math.min(1, this.boost + dt * 0.14);
      if (this.boostLocked && this.boost >= 0.35) this.boostLocked = false;
    }
    const vmaxEff = p.vmax * (this.boosting ? 1.22 : 1);

    let ratio = 0;
    if (this.gear > 0) {
      this.shiftTimer -= dt;
      const R5 = GEAR_RATIOS[5];
      ratio = Math.max(fwdSpeed, 0) / (p.vmax * R5 / GEAR_RATIOS[this.gear - 1]);
      if (ratio > 0.94 && this.gear < 6 && this.shiftTimer <= 0) {
        this.gear++;
        this.shiftTimer = 0.28;
      } else if (this.gear > 1 && Math.max(fwdSpeed, 0) / (p.vmax * R5 / GEAR_RATIOS[this.gear - 2]) < 0.6) {
        this.gear--;
        this.shiftTimer = 0.12;
      }
      ratio = Math.max(fwdSpeed, 0) / (p.vmax * R5 / GEAR_RATIOS[this.gear - 1]);
    } else {
      ratio = Math.max(-fwdSpeed, 0) / REVERSE_MAX;
    }
    let targetRpm = IDLE_RPM + clamp(ratio, 0, 1.02) * (REDLINE_RPM - IDLE_RPM);
    if (this.grounded === 0) targetRpm = Math.max(targetRpm, IDLE_RPM + driveIn * (REDLINE_RPM - IDLE_RPM) * 0.9);
    this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * 12);

    const rn = clamp((this.rpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM), 0, 1);
    const curve = 0.72 + 0.28 * Math.sin(rn * Math.PI * 0.85 + 0.25);
    const gearMul = this.gear > 0 ? Math.pow(GEAR_RATIOS[this.gear - 1] / GEAR_RATIOS[0], 0.55) : 0.8;
    const vLimit = this.gear > 0 ? vmaxEff : REVERSE_MAX;
    const lim = clamp((vLimit - absV) / (vLimit * 0.08), 0, 1);
    let engineF = (this.gear > 0 && this.shiftTimer > 0 ? 0.15 : 1) * driveIn * m * p.accel * curve * gearMul * lim;
    if (this.boosting) engineF += m * 5.5 * lim;
    if (this.gear < 0) engineF = -engineF;

    _force.set(0, -m * G, 0);
    _torque.set(0, 0, 0);
    const driven = p.drive === 'awd' ? 4 : 2;
    const maxLen = SUSP_REST + WHEEL_RADIUS;
    const mw = m * 0.25;
    let grounded = 0;
    let slip = 0;
    const coast = driveIn < 0.05 && brakeIn < 0.05;

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      _mount.copy(w.offset).applyQuaternion(this.quat).add(this.pos);
      const ground = heightAt(_mount.x, _mount.z);
      const d = _up.y > 0.25 ? (_mount.y - ground) / _up.y : 99;
      if (d >= maxLen) {
        w.contact = false;
        w.compression = 0;
        w.dist = maxLen;
        w.slip = 0;
        w.spinVel *= 0.985;
        if (driveIn > 0 && (driven === 4 || !w.front)) w.spinVel += driveIn * 40 * dt;
        w.spin += w.spinVel * dt;
        continue;
      }
      grounded++;
      w.contact = true;
      const comp = Math.min(maxLen - d, SUSP_REST + 0.2);
      const compVel = (comp - w.compression) / dt;
      w.compression = comp;
      w.dist = Math.max(d, WHEEL_RADIUS * 0.55);
      let spring = this.k * comp + this.c * compVel;
      if (comp > SUSP_REST * 0.9) spring += (comp - SUSP_REST * 0.9) * this.k * 6;
      if (spring < 0) spring = 0;
      _f.copy(_up).multiplyScalar(spring);
      this.addForceAt(_f, _mount);

      groundNormal(_mount.x, _mount.z, _n);
      _cp.copy(_up).multiplyScalar(-d).add(_mount);
      _wf.copy(_fwd);
      if (w.front) _wf.applyAxisAngle(_up, -this.steer);
      _wf.addScaledVector(_n, -_wf.dot(_n)).normalize();
      _ws.crossVectors(_n, _wf);
      _r.subVectors(_cp, this.pos);
      _vp.crossVectors(this.angVel, _r).add(this.vel);
      const vLong = _vp.dot(_wf);
      const vLat = _vp.dot(_ws);

      const surf = surfaceAt(_cp.x, _cp.z);
      w.surface = surf;
      const base = SURFACE_GRIP[surf];
      const sg = surf === 'asphalt' ? 1 : base + (1 - base) * p.offroad;
      const load = Math.min(spring, m * G * 0.9);
      let latGrip = p.mu * sg;
      const rearLocked = !w.front && input.handbrake;
      if (rearLocked) latGrip *= 0.32;
      const maxLat = latGrip * load;
      const lat = clamp(-vLat * mw / dt * 0.55, -maxLat, maxLat);

      let lon = 0;
      if (driven === 4 || !w.front) lon += engineF / driven;
      if (brakeIn > 0.05) lon += clamp(-vLong * mw / dt * 0.5, -m * 11 * brakeIn / 4, m * 11 * brakeIn / 4);
      if (rearLocked) lon += clamp(-vLong * mw / dt * 0.5, -m * G * 0.2, m * G * 0.2);
      if (coast) {
        lon -= vLong * mw * 0.25;
        if (absV < 0.8) lon += clamp(-vLong * mw / dt * 0.5, -m * 3, m * 3);
      }
      lon -= vLong * mw * SURFACE_ROLL[surf] * (1 - p.offroad) * 9;
      const maxLon = p.mu * sg * load * 1.1;
      lon = clamp(lon, -maxLon, maxLon);

      _f.copy(_wf).multiplyScalar(lon).addScaledVector(_ws, lat);
      _app.copy(_up).multiplyScalar(-0.2).add(_mount);
      this.addForceAt(_f, _app);

      w.slip = Math.abs(vLat) + (rearLocked ? Math.abs(vLong) * 0.3 : 0);
      if (w.slip > slip) slip = w.slip;
      w.spinVel = rearLocked ? 0 : vLong / WHEEL_RADIUS;
      w.spin += w.spinVel * dt;
      if (i === 2) this.surface = surf;
    }
    this.grounded = grounded;
    this.slip = slip;

    const v = this.vel.length();
    _force.addScaledVector(this.vel, -p.drag * v);
    if (grounded > 0) _force.addScaledVector(_up, -v * v * 0.5);
    else {
      _tmp.crossVectors(_up, Y).multiplyScalar(m * 3);
      _torque.add(_tmp);
    }

    this.vel.addScaledVector(_force, dt / m);
    this.pos.addScaledVector(this.vel, dt);

    _qi.copy(this.quat).invert();
    _tmp.copy(_torque).applyQuaternion(_qi);
    _tmp.set(_tmp.x / p.inertiaX, _tmp.y / p.inertiaY, _tmp.z / p.inertiaZ).applyQuaternion(this.quat);
    this.angVel.addScaledVector(_tmp, dt);
    this.angVel.multiplyScalar(1 / (1 + dt * (grounded > 0 ? 1.4 : 0.5)));
    _q.set(this.angVel.x * dt * 0.5, this.angVel.y * dt * 0.5, this.angVel.z * dt * 0.5, 0).multiply(this.quat);
    this.quat.set(this.quat.x + _q.x, this.quat.y + _q.y, this.quat.z + _q.z, this.quat.w + _q.w).normalize();

    const floor = heightAt(this.pos.x, this.pos.z) + 0.3;
    if (this.pos.y < floor) {
      this.pos.y = floor;
      if (this.vel.y < 0) this.vel.y = 0;
      this.vel.x *= 0.985;
      this.vel.z *= 0.985;
    }

    _up.set(0, 1, 0).applyQuaternion(this.quat);
    if (_up.y < 0.3 && v < 3) this.flippedTime += dt;
    else this.flippedTime = 0;
  }
}
