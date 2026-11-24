// Game orchestrator: renderer, world streaming, vehicle, camera, adaptive quality; state lives outside React.
import {
  ACESFilmicToneMapping, DirectionalLight, Fog, HemisphereLight, MeshStandardMaterial, PCFSoftShadowMap,
  PerspectiveCamera, Scene, WebGLRenderer,
} from 'three';
import { useGarage } from '../store/garage';
import { useHud, useSession } from '../store/hud';
import { useSettings } from '../store/settings';
import { CarView } from '../vehicle/carMesh';
import { getCar, paramsFor } from '../vehicle/cars';
import { Vehicle } from '../vehicle/physics';
import { ChunkManager } from '../world/chunks';
import { Props } from '../world/props';
import { Sky } from '../world/sky';
import { CameraRig } from './camera';
import { Input } from './input';
import { FixedLoop } from './loop';
import { AdaptiveResolution, PRESETS, type PresetConfig, type QualityPreset } from './quality';

export class Game {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(62, 1, 0.1, 1600);
  private readonly rig: CameraRig;
  private readonly input = new Input();
  private readonly loop: FixedLoop;
  private readonly adaptive = new AdaptiveResolution();
  private readonly terrainMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
  private readonly chunks: ChunkManager;
  private readonly props: Props;
  private readonly sky: Sky;
  private readonly sun = new DirectionalLight('#fff0d8', 2.6);
  private readonly hemi = new HemisphereLight('#d8e7ff', '#4a5a32', 1.05);
  private readonly fog: Fog;
  private readonly vehicle: Vehicle;
  private readonly car: CarView;
  private readonly ro: ResizeObserver;
  private readonly unsubs: Array<() => void> = [];
  private preset: PresetConfig;
  private hudTimer = 0;

  constructor(private readonly container: HTMLElement) {
    const quality = useSettings.getState().quality;
    this.preset = PRESETS[quality];
    this.renderer = new WebGLRenderer({ antialias: this.preset.antialias, powerPreference: 'high-performance', stencil: false });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    const el = this.renderer.domElement;
    el.style.display = 'block';
    el.style.width = '100%';
    el.style.height = '100%';
    container.appendChild(el);

    this.sky = new Sky(this.scene);
    this.fog = new Fog(this.sky.horizon, 60, 240);
    this.scene.fog = this.fog;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    const sc = this.sun.shadow.camera;
    sc.left = -55; sc.right = 55; sc.top = 55; sc.bottom = -55; sc.near = 10; sc.far = 260;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;

    this.chunks = new ChunkManager(this.scene, this.terrainMat, this.preset.ringRadius);
    this.props = new Props(this.scene);

    const garage = useGarage.getState();
    const def = getCar(garage.carId);
    this.vehicle = new Vehicle(paramsFor(def));
    this.vehicle.placeAt(0, 0, 0);
    this.car = new CarView(def, garage.paint);
    this.scene.add(this.car.root, this.car.wheels);
    this.rig = new CameraRig(this.camera);

    this.chunks.buildAll(0, 0);
    this.applyPreset(quality);

    this.unsubs.push(
      useSettings.subscribe((s, prev) => {
        if (s.quality !== prev.quality) this.applyPreset(s.quality);
      }),
      useSession.subscribe((s, prev) => {
        if (s.resetCount !== prev.resetCount) this.resetCar();
      }),
      useGarage.subscribe((s) => this.car.setPaint(s.paint ?? getCar(s.carId).paint)),
    );

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();

    this.loop = new FixedLoop({ frame: this.frame, fixed: this.fixed, render: this.render });
  }

  start(): void {
    this.loop.start();
  }

  private applyPreset(q: QualityPreset): void {
    this.preset = PRESETS[q];
    this.chunks.setRadius(this.preset.ringRadius);
    const far = this.preset.ringRadius * 64 + 8;
    this.fog.near = far * 0.3;
    this.fog.far = far;
    this.sun.castShadow = this.preset.shadows;
    if (this.sun.shadow.mapSize.x !== this.preset.shadowMapSize) {
      this.sun.shadow.mapSize.set(this.preset.shadowMapSize, this.preset.shadowMapSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.applyPixelRatio();
  }

  private applyPixelRatio(): void {
    this.renderer.setPixelRatio(this.adaptive.pixelRatio(this.preset.maxPixelRatio));
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private resetCar(): void {
    const v = this.vehicle;
    v.placeAt(v.pos.x, v.pos.z, v.yaw);
  }

  private readonly frame = (dt: number): void => {
    this.input.poll();
    const session = useSession.getState();
    if (this.input.consume('pause')) session.togglePause();
    const cam = this.input.consume('camera');
    const reset = this.input.consume('reset');
    if (!useSession.getState().paused) {
      if (cam) this.rig.cycle();
      if (reset) this.resetCar();
    }
    if (this.adaptive.update(dt)) this.applyPixelRatio();
  };

  private readonly fixed = (dt: number): void => {
    if (useSession.getState().paused) return;
    this.vehicle.step(dt, this.input.state);
    if (this.vehicle.flippedTime > 2.5) this.resetCar();
  };

  private readonly render = (alpha: number, dt: number): void => {
    const paused = useSession.getState().paused;
    const v = this.vehicle;
    this.car.update(v, paused ? 1 : alpha);
    const cp = this.car.root.position;
    this.rig.update(dt, cp, this.car.root.quaternion, Math.abs(v.speed), v.boosting);
    this.chunks.update(cp.x, cp.z, 3);
    this.props.update(cp.x, cp.z, this.preset.treeRadius);
    this.sky.update(this.camera.position);
    this.sun.position.copy(cp).addScaledVector(this.sky.sunDir, 140);
    this.sun.target.position.copy(cp);
    this.sun.target.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.1) {
      this.hudTimer = 0;
      useHud.setState({
        speedKmh: Math.round(Math.abs(v.speed) * 3.6),
        gear: v.gear < 0 ? 'R' : Math.abs(v.speed) < 0.5 && this.input.state.throttle < 0.05 ? 'N' : String(v.gear),
        rpm: v.rpm,
        boost: v.boost,
        boostActive: v.boosting,
        boostLocked: v.boostLocked,
        surface: v.surface,
        fps: Math.round(this.adaptive.fps),
        resScale: this.adaptive.scale,
        camera: this.rig.mode,
      });
    }
  };

  dispose(): void {
    this.loop.stop();
    this.input.dispose();
    this.ro.disconnect();
    for (const u of this.unsubs) u();
    this.chunks.dispose();
    this.props.dispose();
    this.sky.dispose();
    this.car.dispose();
    this.terrainMat.dispose();
    this.sun.shadow.map?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
