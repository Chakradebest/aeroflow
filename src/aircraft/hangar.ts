/** Shows one aircraft in a studio of soft light, to walk around. */
import {
  ACESFilmicToneMapping,
  BackSide,
  Box3,
  Color,
  DirectionalLight,
  type Group,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { paintedModel } from './models';

const decoder = new DRACOLoader().setDecoderPath('/draco/');
export const loader = new GLTFLoader().setDRACOLoader(decoder);

export async function loadPainted(aircraft: string, airline: string): Promise<Group> {
  const model = await paintedModel(aircraft, airline);
  return (await loader.parseAsync(model.buffer, '')).scene;
}

/** A sky to be mirrored in the paint: bright above, a band of light at the horizon, dark below. */
function sky(): Scene {
  const scene = new Scene();
  scene.add(
    new Mesh(
      new SphereGeometry(50, 32, 24),
      new ShaderMaterial({
        side: BackSide,
        vertexShader: 'varying vec3 v; void main() { v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec3 v; void main() {
          float h = normalize(v).y;
          vec3 c = mix(vec3(0.55, 0.62, 0.72), vec3(0.16, 0.28, 0.52), smoothstep(0.0, 0.7, h));
          c += vec3(1.5, 1.3, 1.1) * exp(-pow(h - 0.04, 2.0) * 90.0) * 0.55;
          c = mix(c, vec3(0.10, 0.11, 0.13), smoothstep(0.0, -0.12, h));
          // Two long lamps overhead, which draw the lines of the fuselage.
          float lamp = smoothstep(0.93, 0.96, h) + smoothstep(0.04, 0.02, abs(normalize(v).z - 0.55)) * step(0.35, h);
          gl_FragColor = vec4(c + lamp * 3.0, 1.0);
        }`,
      }),
    ),
  );
  return scene;
}

export class Hangar {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(28, 1, 0.5, 900);
  private model: Group | undefined;
  private view = { turn: 0.75, tilt: 0.17, far: 2.05 };
  private goal = { ...this.view };
  private size = 60;
  private frame = 0;
  private last = 0;
  private touched = 0;
  private gone = false;
  private wanted = 0;

  constructor(
    canvas: HTMLCanvasElement,
    /** Turns by itself until someone touches it. */
    private readonly turns: boolean,
  ) {
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    const maker = new PMREMGenerator(this.renderer);
    this.scene.environment = maker.fromScene(sky(), 0.02).texture;
    maker.dispose();
    const sun = new DirectionalLight(new Color('#fff1de'), 2.4);
    sun.position.set(40, 70, 50);
    this.scene.add(sun);
    document.addEventListener('visibilitychange', this.wake);
    this.wake();
  }

  async show(aircraft: string, airline: string) {
    const turn = ++this.wanted;
    const model = await loadPainted(aircraft, airline);
    if (this.gone || turn !== this.wanted) return discard(model);
    if (this.model) {
      this.scene.remove(this.model);
      discard(this.model);
    }
    this.model = model;
    const box = new Box3().setFromObject(model);
    this.size = box.getSize(new Vector3()).length();
    model.position.sub(box.getCenter(new Vector3()));
    model.traverse((part) => {
      if (part instanceof Mesh) (part.material as MeshStandardMaterial).envMapIntensity = 0.95;
    });
    this.scene.add(model);
    this.wake();
  }

  resize(width: number, height: number) {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.wake();
  }

  drag(dx: number, dy: number) {
    this.touched = performance.now();
    this.goal.turn += dx * 0.006;
    this.goal.tilt = Math.max(-0.7, Math.min(1.5, this.goal.tilt + dy * 0.005));
    this.wake();
  }

  zoomBy(share: number) {
    this.goal.far = Math.max(0.55, Math.min(3.2, this.goal.far * share));
    this.wake();
  }

  private wake = () => {
    if (!this.frame && !this.gone && !document.hidden) this.frame = requestAnimationFrame(this.step);
  };

  private step = (now: number) => {
    this.frame = 0;
    if (this.gone || document.hidden) return;
    const passed = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const turning = this.turns && now - this.touched > 6000;
    if (turning) this.goal.turn += passed * 0.12;
    const share = 1 - Math.exp(-passed * 7);
    let left = 0;
    for (const key of ['turn', 'tilt', 'far'] as const) {
      const gap = this.goal[key] - this.view[key];
      this.view[key] += gap * share;
      left = Math.max(left, Math.abs(gap));
    }
    const { turn, tilt, far } = this.view;
    const wide = Math.max(1, 1.35 / this.camera.aspect);
    const distance = this.size * far * wide * 0.75;
    this.camera.position.set(
      Math.cos(turn) * Math.cos(tilt) * distance,
      Math.sin(tilt) * distance,
      Math.sin(turn) * Math.cos(tilt) * distance,
    );
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
    if (turning || left > 0.0005) this.wake();
    else if (this.turns) setTimeout(this.wake, 1000);
  };

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    document.removeEventListener('visibilitychange', this.wake);
    if (this.model) discard(this.model);
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }
}

export function discard(model: Group) {
  model.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    part.geometry.dispose();
    (part.material as MeshBasicMaterial).dispose();
  });
}
