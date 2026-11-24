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
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = h > 0.0 ? mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.55)) : mix(uHorizon, uGround, clamp(-h * 4.0, 0.0, 1.0));
          float s = max(dot(d, uSunDir), 0.0);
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
