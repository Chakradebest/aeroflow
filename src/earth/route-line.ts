import {
  CatmullRomCurve3,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  ShaderMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { along, angleBetween } from '../flight/route';
import { toVector } from './sun';

type Point = { lat: number; lon: number };

/** A flight's way over the globe: what was flown in color, what is left in white. */
export class RouteLine {
  readonly group = new Group();
  private readonly line: Mesh<TubeGeometry, ShaderMaterial>;
  private readonly dots: Mesh<SphereGeometry, MeshBasicMaterial>[];
  private readonly plane: Mesh<SphereGeometry, MeshBasicMaterial>;
  private readonly height: number;

  constructor(
    private readonly from: Point,
    private readonly to: Point,
    color: string,
  ) {
    const angle = angleBetween(from, to);
    // Longer routes rise further off the ground, so they don't sink into the horizon.
    this.height = Math.min(0.1, angle * 0.075);
    const steps = Math.max(16, Math.ceil(angle * 60));
    const curve = new CatmullRomCurve3(
      Array.from({ length: steps + 1 }, (_, i) => this.at(i / steps)),
    );
    const accent = new Color(color);
    this.line = new Mesh(
      new TubeGeometry(curve, steps * 2, 0.00001, 6),
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { width: { value: 0.002 }, flown: { value: 1 }, accent: { value: accent } },
        vertexShader: /* glsl */ `
          uniform float width;
          varying float way;
          void main() {
            way = uv.x;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * width, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float flown;
          uniform vec3 accent;
          varying float way;
          void main() {
            bool done = way <= flown;
            gl_FragColor = vec4(done ? accent : vec3(1.0), done ? 1.0 : 0.5);
            #include <colorspace_fragment>
          }`,
      }),
    );
    const dot = (tint: Color) =>
      new Mesh(new SphereGeometry(1, 20, 14), new MeshBasicMaterial({ color: tint }));
    this.dots = [dot(new Color('white')), dot(new Color('white'))];
    this.dots[0]?.position.copy(this.at(0));
    this.dots[1]?.position.copy(this.at(1));
    this.plane = dot(accent);
    this.plane.visible = false;
    this.group.add(this.line, ...this.dots, this.plane);
  }

  private at(share: number): Vector3 {
    const { lat, lon } = along(this.from, this.to, share);
    const up = 1.0015 + this.height * Math.sin(Math.PI * share);
    return new Vector3(...toVector(lat, lon)).multiplyScalar(up);
  }

  setProgress(share: number | null) {
    (this.line.material.uniforms.flown as { value: number }).value = share ?? 1;
    this.plane.visible = share !== null;
    if (share !== null) this.plane.position.copy(this.at(Math.max(0, Math.min(1, share))));
  }

  /** Keeps lines and dots about equally wide on screen, from near and far. */
  setWidth(distance: number) {
    (this.line.material.uniforms.width as { value: number }).value = distance * 0.0011;
    for (const dot of this.dots) dot.scale.setScalar(distance * 0.0042);
    this.plane.scale.setScalar(distance * 0.0064);
  }

  dispose() {
    this.group.removeFromParent();
    for (const mesh of [this.line, ...this.dots, this.plane]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
