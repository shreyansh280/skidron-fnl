// Fixed 60 Hz simulation with accumulator; variable-rate render receives interpolation alpha.
export interface LoopHooks {
  frame(dt: number): void;
  fixed(dt: number): void;
  render(alpha: number, dt: number): void;
}

export const FIXED_DT = 1 / 60;
const MAX_STEPS = 5;

export class FixedLoop {
  private acc = 0;
  private last = 0;
  private raf = 0;
  private running = false;

  constructor(private readonly hooks: LoopHooks) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private readonly tick = (now: number): void => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.tick);
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (dt > 0.25) dt = 0.25;
    if (dt < 0) dt = 0;
    this.hooks.frame(dt);
    this.acc += dt;
    let steps = 0;
    while (this.acc >= FIXED_DT && steps < MAX_STEPS) {
      this.hooks.fixed(FIXED_DT);
      this.acc -= FIXED_DT;
      steps++;
    }
    if (steps === MAX_STEPS) this.acc = 0;
    this.hooks.render(this.acc / FIXED_DT, dt);
  };
}
