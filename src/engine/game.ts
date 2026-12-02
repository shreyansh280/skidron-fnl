// Game orchestrator: renderer, world streaming, vehicle, camera, adaptive quality; state lives outside React.
import {
  ACESFilmicToneMapping, DirectionalLight, Fog, HemisphereLight, MeshStandardMaterial, PCFSoftShadowMap, Vector2,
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
import { biomeAt } from '../world/terrain';
import { nearestRoadPoint } from '../world/roads';
import { createTerrainTextures, TERRAIN_TILE_SCALE } from '../world/textures';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { CameraRig } from './camera';
import { Input } from './input';
import { FixedLoop } from './loop';
import { AdaptiveResolution, PRESETS, type PresetConfig, type QualityPreset } from './quality';

export class Game {
  private readonly renderer: WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly resetPoint = { x: 0, z: 0, yaw: 0 };
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(62, 1, 0.1, 1600);
  private readonly rig: CameraRig;
  private readonly input = new Input();
  private readonly loop: FixedLoop;
  private readonly adaptive = new AdaptiveResolution();
  private readonly terrainMat: MeshStandardMaterial;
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
    this.renderer.outputColorSpace = 'srgb';
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    const el = this.renderer.domElement;
    el.style.display = 'block';
    el.style.width = '100%';
    el.style.height = '100%';
    container.appendChild(el);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new Vector2(1, 1), 0.28, 0.45, 0.82);
    this.composer.addPass(this.bloomPass);

    this.sky = new Sky(this.scene);
    const textures = createTerrainTextures(this.preset.texRes);
    this.terrainMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
    this.terrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uDirt = { value: textures.dirt }; shader.uniforms.uMud = { value: textures.mud };
      shader.uniforms.uGrass = { value: textures.grass }; shader.uniforms.uRock = { value: textures.rock };
      shader.uniforms.uMoss = { value: textures.moss }; shader.uniforms.uTile = { value: TERRAIN_TILE_SCALE };
      shader.uniforms.uAsphalt = { value: textures.asphalt };
      shader.vertexShader = `attribute vec4 terrainData; attribute float terrainSurface; varying vec4 vTerrainData; varying float vTerrainSurface; varying vec3 vTerrainWorld;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n vTerrainData = terrainData; vTerrainSurface = terrainSurface; vTerrainWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = `uniform sampler2D uDirt; uniform sampler2D uMud; uniform sampler2D uGrass; uniform sampler2D uRock; uniform sampler2D uMoss; uniform sampler2D uAsphalt; uniform vec2 uTile; varying vec4 vTerrainData; varying float vTerrainSurface; varying vec3 vTerrainWorld;\n${shader.fragmentShader}`.replace('#include <map_fragment>', `vec2 terrainUv = vTerrainWorld.xz * uTile; vec3 dirtColor = texture2D(uDirt, terrainUv).rgb; vec3 grassColor = texture2D(uGrass, terrainUv * 0.92).rgb; vec3 mudColor = texture2D(uMud, terrainUv * 1.13).rgb; vec3 rockColor = texture2D(uRock, terrainUv * 0.8).rgb; vec3 mossColor = texture2D(uMoss, terrainUv * 0.63).rgb; vec3 asphaltColor = texture2D(uAsphalt, terrainUv * 0.7).rgb; vec3 terrainColor = mix(mix(grassColor, dirtColor, 0.42) * vTerrainData.x + mudColor * vTerrainData.y + rockColor * vTerrainData.z + mossColor * vTerrainData.w, asphaltColor, vTerrainSurface); diffuseColor.rgb *= terrainColor * 1.7; diffuseColor.rgb *= 1.0 - vTerrainData.y * 0.25;`);
    };
    this.terrainMat.needsUpdate = true;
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
    this.props.setGrass(this.preset.grass);
    const far = this.preset.ringRadius * 64 + 8;
    this.fog.near = far * 0.3;
    this.fog.far = far;
    this.sun.castShadow = this.preset.shadows;
    this.bloomPass.enabled = this.preset.bloom;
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
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private resetCar(): void {
    const v = this.vehicle;
    nearestRoadPoint(v.pos.x, v.pos.z, this.resetPoint);
    v.placeAt(this.resetPoint.x, this.resetPoint.z, this.resetPoint.yaw);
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
    this.composer.render();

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
         biome: biomeAt(v.pos.x, v.pos.z),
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
    this.composer.dispose();
    this.renderer.domElement.remove();
  }
}
