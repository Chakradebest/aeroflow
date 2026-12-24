/** Shows one aircraft in a studio of soft light, to walk around. */
import {
  AdditiveBlending,
  ACESFilmicToneMapping,
  BackSide,
  Box3,
  Color,
  DirectionalLight,
  DoubleSide,
  type Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  type MeshStandardMaterial,
  PCFSoftShadowMap,
  Sprite,
  SpriteMaterial,
  CanvasTexture,
  Vector4,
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
import { modelOf, paintedModel } from './models';
import { bodyOf, engineOf, KINDS, type Lamp, lampsOf, SKIN, spotsOf } from './skin';

const decoder = new DRACOLoader().setDecoderPath('/draco/');
export const loader = new GLTFLoader().setDRACOLoader(decoder);

export async function loadPainted(aircraft: string, airline: string): Promise<Group> {
  const model = await paintedModel(aircraft, airline);
  const scene = (await loader.parseAsync(model.buffer, '')).scene;
  dress(scene, modelOf(aircraft));
  return scene;
}

/** Turned by the hangar. */
const spin = { value: 0 };

/** Gives a model the surfaces of skin.ts. */
function dress(model: Group, name: string) {
  const spots = spotsOf(name);
  const uniforms = {
    ...Object.fromEntries([0, 1, 2, 3].map((i) => [`engine${i}`, { value: new Vector4(...engineOf(spots, i)) }])),
    body: { value: new Vector4(...bodyOf(spots)) },
    spin,
  };
  model.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    part.castShadow = part.receiveShadow = true;
    const old = part.material as MeshStandardMaterial;
    const kind = Math.max(0, KINDS.findIndex((known) => known === old.name));
    // Lacquer over the paint: a sharp reflection on top of the soft one.
    const made = new MeshPhysicalMaterial({ map: old.map, color: old.color, roughness: 1, metalness: 1, clearcoat: kind < 2 ? 0.55 : 0, clearcoatRoughness: 0.09, side: DoubleSide });
    if (made.map) made.map.anisotropy = 16;
    made.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 skinPlace; varying vec3 skinNormal; varying mat3 skinTurn;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nskinPlace = position; skinNormal = normal; skinTurn = normalMatrix;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 skinPlace; varying vec3 skinNormal; varying mat3 skinTurn; uniform vec4 engine0, engine1, engine2, engine3, body; uniform float spin;\n${SKIN}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          Skin skin = skinOf(${kind}, skinPlace, normalize(skinNormal), diffuseColor.rgb, engine0, engine1, engine2, engine3, body, spin, 0.0);
          diffuseColor.rgb = skin.color;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = skin.rough;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = skin.metal;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize(skinTurn * skin.normal) * (gl_FrontFacing ? 1.0 : -1.0);')
        .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = normal;')
        .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= skin.open; reflectedLight.indirectSpecular *= mix(1.0, skin.open, 0.7);${kind < 2 ? ' material.clearcoat *= 1.0 - skin.metal;' : ''}`);
    };
    made.customProgramCacheKey = () => `skin${kind}`;
    part.material = made;
    old.dispose();
  });
}

/** A soft point of light. */
function glow(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
  const fade = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, 'white');
  fade.addColorStop(0.12, 'rgb(255 255 255 / 0.75)');
  fade.addColorStop(0.4, 'rgb(255 255 255 / 0.14)');
  fade.addColorStop(1, 'rgb(255 255 255 / 0)');
  pen.fillStyle = fade;
  pen.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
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
          c = mix(c, vec3(0.13, 0.12, 0.115), smoothstep(0.0, -0.10, h));
          // Two long lamps overhead, which draw the lines of the fuselage.
          float lamp = smoothstep(0.93, 0.96, h) + smoothstep(0.04, 0.02, abs(normalize(v).z - 0.55)) * step(0.35, h);
          gl_FragColor = vec4(c + lamp * 4.2, 1.0);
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
  private readonly sun = new DirectionalLight(new Color('#ffe9cf'), 3.4);
  private lamps: { lamp: Lamp; sprite: Sprite }[] = [];
  private readonly glow = glow();
  private view = { turn: 0.72, tilt: 0.2, far: 2.35 };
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
    this.renderer.toneMappingExposure = 0.78;
    const maker = new PMREMGenerator(this.renderer);
    this.scene.environment = maker.fromScene(sky(), 0.02).texture;
    maker.dispose();
    const { sun } = this;
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.06;
    sun.shadow.radius = 5;
    this.scene.add(sun, sun.target);
    // A little blue from behind draws the outline against the dark.
    const back = new DirectionalLight(new Color('#8fb8ff'), 1.5);
    back.position.set(-60, 18, -50);
    this.scene.add(back);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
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
    this.scene.environmentIntensity = 0.62;
    // The shadows of just this aircraft, as sharp as they can be.
    const { sun, size } = this;
    sun.position.set(0.42, 0.78, 0.46).multiplyScalar(size);
    const box_ = sun.shadow.camera;
    Object.assign(box_, { left: -size / 2, right: size / 2, top: size / 2, bottom: -size / 2, near: size * 0.3, far: size * 1.8 });
    box_.updateProjectionMatrix();
    this.lamps = lampsOf(spotsOf(modelOf(aircraft))).map((lamp) => {
      const sprite = new Sprite(new SpriteMaterial({ map: this.glow, color: lamp.color, blending: AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
      sprite.position.set(...lamp.at);
      sprite.scale.setScalar(lamp.size);
      model.add(sprite);
      return { lamp, sprite };
    });
    this.scene.add(model);
    this.wake();
  }

  resize(width: number, height: number) {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    // In the middle of the space between the panels, not of the window.
    const aside = width > 900 ? Math.min(150, width * 0.1) : 0;
    this.camera.setViewOffset(width, height, -aside, height * 0.045, width, height);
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
    if (this.turns) spin.value -= passed * 1.6;
    for (const { lamp, sprite } of this.lamps) sprite.visible = lamp.lit(now / 1000) > 0;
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
    if (turning || left > 0.0005 || this.turns) this.wake();
  };

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    document.removeEventListener('visibilitychange', this.wake);
    if (this.model) discard(this.model);
    this.scene.environment?.dispose();
    this.glow.dispose();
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
