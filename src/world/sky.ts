// Gradient sky dome with sun disc; follows the camera, matches scene fog at the horizon.
import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector3, type Scene } from 'three';

export class Sky {
  readonly mesh: Mesh;
  readonly sunDir = new Vector3(0.45, 0.62, 0.35).normalize();
  readonly horizon = new Color('#cfdced');
  private readonly material: ShaderMaterial;

  constructor(scene: Scene) {
    this.material = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: new Color('#5b8fd6') },
        uHorizon: { value: this.horizon },
        uGround: { value: new Color('#b9c6cf') },
        uSunDir: { value: this.sunDir },
        uSunColor: { value: new Color('#fff1d6') },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uGround; uniform vec3 uSunDir; uniform vec3 uSunColor;
        float cloud(vec3 p) { return smoothstep(0.52, 0.7, sin(p.x * 2.1 + sin(p.z * 1.7)) * 0.5 + sin(p.z * 3.4) * 0.25 + 0.5); }
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = h > 0.0 ? mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.55)) : mix(uHorizon, uGround, clamp(-h * 4.0, 0.0, 1.0));
          float s = max(dot(d, uSunDir), 0.0);
           float clouds = cloud(d / max(d.y, 0.12));
           col = mix(col, vec3(0.96, 0.97, 0.94), clouds * smoothstep(0.08, 0.65, d.y) * 0.16);
           col += uSunColor * (pow(s, 1200.0) * 6.0 + pow(s, 24.0) * 0.22 + pow(s, 4.0) * 0.06);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new Mesh(new SphereGeometry(1000, 32, 16), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
    scene.add(this.mesh);
  }

  update(cameraPos: Vector3): void {
    this.mesh.position.copy(cameraPos);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
