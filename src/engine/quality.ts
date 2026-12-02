// Quality presets + adaptive resolution (down when avg FPS < 50 for 2 s, up when > 58 for 2 s).
export type QualityPreset = 'low' | 'medium' | 'high';

export interface PresetConfig {
  ringRadius: number;
  treeRadius: number;
  shadows: boolean;
  shadowMapSize: number;
  maxPixelRatio: number;
  bloom: boolean;
  particles: number;
  antialias: boolean;
  texRes: number;
  grass: boolean;
}

export const PRESETS: Readonly<Record<QualityPreset, PresetConfig>> = {
  low: { ringRadius: 3, treeRadius: 2, shadows: false, shadowMapSize: 512, maxPixelRatio: 1, bloom: false, particles: 0.4, antialias: false, texRes: 128, grass: false },
  medium: { ringRadius: 4, treeRadius: 3, shadows: true, shadowMapSize: 1024, maxPixelRatio: 1.25, bloom: false, particles: 0.7, antialias: true, texRes: 256, grass: true },
  high: { ringRadius: 5, treeRadius: 3, shadows: true, shadowMapSize: 2048, maxPixelRatio: 1.5, bloom: true, particles: 1, antialias: true, texRes: 512, grass: true },
};

export class AdaptiveResolution {
  scale = 1;
  fps = 60;
  private acc = 0;
  private frames = 0;
  private lowTime = 0;
  private highTime = 0;

  update(dt: number): boolean {
    this.acc += dt;
    this.frames++;
    if (this.acc < 0.5) return false;
    this.fps = this.frames / this.acc;
    const span = this.acc;
    this.acc = 0;
    this.frames = 0;
    this.lowTime = this.fps < 50 ? this.lowTime + span : 0;
    this.highTime = this.fps > 58 ? this.highTime + span : 0;
    if (this.lowTime >= 2 && this.scale > 0.6) {
      this.scale = Math.max(0.6, this.scale - 0.1);
      this.lowTime = 0;
      return true;
    }
    if (this.highTime >= 2 && this.scale < 1) {
      this.scale = Math.min(1, this.scale + 0.1);
      this.highTime = 0;
      return true;
    }
    return false;
  }

  pixelRatio(maxPixelRatio: number): number {
    return Math.min(window.devicePixelRatio || 1, maxPixelRatio) * this.scale;
  }
}
