// Keyboard + gamepad input merged into one analog state; edge-triggered actions are consumed per frame.
export interface InputState {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  boost: boolean;
}

export type InputAction = 'camera' | 'reset' | 'pause';

const BLOCK = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
const DEADZONE = 0.12;

export class Input {
  readonly state: InputState = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };
  private readonly keys = new Set<string>();
  private readonly pressed: Record<InputAction, boolean> = { camera: false, reset: false, pause: false };
  private readonly padPrev = new Uint8Array(17);

  constructor() {
    window.addEventListener('keydown', this.onDown);
    window.addEventListener('keyup', this.onUp);
    window.addEventListener('blur', this.onBlur);
  }

  private readonly onDown = (e: KeyboardEvent): void => {
    if (BLOCK.has(e.code)) e.preventDefault();
    if (!e.repeat) {
      if (e.code === 'KeyC') this.pressed.camera = true;
      else if (e.code === 'KeyR') this.pressed.reset = true;
      else if (e.code === 'Escape' || e.code === 'KeyP') this.pressed.pause = true;
    }
    this.keys.add(e.code);
  };

  private readonly onUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly onBlur = (): void => {
    this.keys.clear();
  };

  private key(a: string, b: string): number {
    return this.keys.has(a) || this.keys.has(b) ? 1 : 0;
  }

  poll(): void {
    const s = this.state;
    s.throttle = this.key('KeyW', 'ArrowUp');
    s.brake = this.key('KeyS', 'ArrowDown');
    s.steer = this.key('KeyD', 'ArrowRight') - this.key('KeyA', 'ArrowLeft');
    s.handbrake = this.keys.has('Space');
    s.boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    this.pollPad();
  }

  private pollPad(): void {
    if (typeof navigator.getGamepads !== 'function') return;
    const pads = navigator.getGamepads();
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (!p || !p.connected) continue;
      const s = this.state;
      const ax = p.axes.length > 0 ? p.axes[0] : 0;
      if (Math.abs(ax) > DEADZONE) s.steer = Math.sign(ax) * ((Math.abs(ax) - DEADZONE) / (1 - DEADZONE));
      const b = p.buttons;
      if (b.length > 7) s.throttle = Math.max(s.throttle, b[7].value);
      if (b.length > 6) s.brake = Math.max(s.brake, b[6].value);
      if (b.length > 0 && b[0].pressed) s.handbrake = true;
      if ((b.length > 1 && b[1].pressed) || (b.length > 5 && b[5].pressed)) s.boost = true;
      this.edge(b, 3, 'camera');
      this.edge(b, 2, 'reset');
      this.edge(b, 9, 'pause');
      return;
    }
  }

  private edge(b: readonly GamepadButton[], idx: number, action: InputAction): void {
    if (idx >= b.length) return;
    const down = b[idx].pressed ? 1 : 0;
    if (down && !this.padPrev[idx]) this.pressed[action] = true;
    this.padPrev[idx] = down;
  }

  consume(a: InputAction): boolean {
    const v = this.pressed[a];
    this.pressed[a] = false;
    return v;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onDown);
    window.removeEventListener('keyup', this.onUp);
    window.removeEventListener('blur', this.onBlur);
  }
}
