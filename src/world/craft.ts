/** The aircraft itself in the landscape, and the cameras around it. */
import { lengthOf, modelOf, paintedModel } from '../aircraft/models';
import { bodyOf, engineOf, type Lamp, lampsOf, SKIN, spotsOf, TRACE } from '../aircraft/skin';
import type { Eye } from '../cabin/cabin';
import type { Flight } from '../ipc';
import {
  Axis,
  type Billboard,
  BillboardCollection,
  BlendOption,
  Cartesian4,
  Color,
  CustomShader,
  LightingModel,
  UniformType,
  VaryingType,
  Cartesian3,
  Math as CesiumMath,
  Matrix3,
  Matrix4,
  Model,
  type Scene,
  Transforms,
} from './cesium';

export type Camera = 'flat' | 'inside' | 'outside' | 'follow' | 'rear' | 'front' | 'side' | 'wing' | 'above' | 'orbit' | 'free';

/**
 * Where a camera stands and what it looks at, in lengths of the aircraft: forward, left, up.
 * `outside` looks out of the aircraft, and `free` is moved by the user.
 */
const PLACES: Record<Exclude<Camera, 'flat' | 'inside' | 'outside' | 'free'>, { at: Triple; to: Triple }> = {
  follow: { at: [-1.4, 0.3, 0.26], to: [0.3, 0, 0] },
  rear: { at: [-1.35, 0, 0.13], to: [0.5, 0, 0.02] },
  front: { at: [1.05, 0.42, 0.1], to: [0, 0, 0] },
  side: { at: [0.02, 1.35, 0.1], to: [0, 0, 0.01] },
  wing: { at: [-0.32, 0.11, 0.1], to: [0.12, 0.5, 0.0] },
  above: { at: [-0.12, 0, 1.9], to: [0.02, 0, 0] },
  orbit: { at: [-0.9, 0.9, 0.4], to: [0, 0, 0] },
};
type Triple = [number, number, number];
type Point = InstanceType<typeof Cartesian3>;
type Frame = InstanceType<typeof Matrix4>;

export interface Pose {
  lon: number;
  lat: number;
  height: number;
  /** In degrees. */
  heading: number;
  pitch: number;
  roll: number;
}

/** Eases a value toward its goal, equally fast at every frame rate. */
export const ease = (from: number, to: number, seconds: number, speed: number) =>
  from + (to - from) * (1 - Math.exp(-seconds * speed));

export class Craft {
  private model: Model | undefined;
  /** The same without its hull, for the view from inside. */
  private open: Model | undefined;
  private gone = false;
  private readonly skin: CustomShader;
  private readonly lights: BillboardCollection;
  private readonly lamps: { lamp: Lamp; light: Billboard }[];
  private readonly length: number;
  private at: Triple | undefined;
  private to: Triple = [0, 0, 0];
  /** What the user turned the camera by, in degrees, and how much closer they came. */
  private turned = { around: 0, over: 0, far: 1 };
  private readonly frame = new Matrix4();

  constructor(
    private readonly scene: Scene,
    flight: Flight,
    problem: (text: string) => void,
  ) {
    this.length = lengthOf(flight.aircraft);
    const spots = spotsOf(modelOf(flight.aircraft));
    this.skin = skinShader(spots);
    this.lights = scene.primitives.add(new BillboardCollection({ blendOption: BlendOption.TRANSLUCENT }));
    this.lamps = lampsOf(spots).map((lamp) => ({
      lamp,
      light: this.lights.add({ position: Cartesian3.ZERO, image: glow(), color: Color.fromCssColorString(lamp.color), sizeInMeters: true, width: lamp.size, height: lamp.size }),
    }));
    const fail = (error: unknown) => {
      console.error(error);
      problem("The aircraft couldn't be shown.");
    };
    this.load(flight, false).then((model) => (this.model = model), fail);
    this.load(flight, true).then((model) => (this.open = model), fail);
  }

  private async load({ aircraft, airline }: Flight, open: boolean): Promise<Model | undefined> {
    const address = URL.createObjectURL(new Blob([await paintedModel(aircraft, airline, open)]));
    const model = await Model.fromGltfAsync({
      url: address,
      upAxis: Axis.Y,
      forwardAxis: Axis.X,
      incrementallyLoadTextures: false,
      customShader: this.skin,
      // Light from the sky and the ground. As it comes it is too dim and too blue for the side in the shade.
      environmentMapOptions: { brightness: 1.9, saturation: 0.6, atmosphereScatteringIntensity: 3, groundAlbedo: 0.35 },
    });
    model.readyEvent.addEventListener(() => URL.revokeObjectURL(address));
    if (this.gone) {
      model.destroy();
      return undefined;
    }
    model.show = false;
    // The landscape is lit by photographs. The aircraft needs more light to match them.
    model.lightColor = new Cartesian3(3.6, 3.45, 3.2);
    return this.scene.primitives.add(model) as Model;
  }

  turnBy(dx: number, dy: number) {
    this.turned.around -= dx * 0.25;
    this.turned.over = Math.max(-60, Math.min(70, this.turned.over + dy * 0.2));
  }

  zoomBy(share: number) {
    this.turned.far = Math.max(0.35, Math.min(8, this.turned.far * share));
  }

  /** How dark it is outside, from 0 to 1, for the windows and the lamps. */
  set night(share: number) {
    this.skin.setUniform('u_night', share);
    this.dark = share;
  }
  private dark = 0;

  /** Back to how a camera is meant to be, when another one is chosen. */
  reset() {
    this.turned = { around: 0, over: 0, far: 1 };
  }

  /** Puts the aircraft where it is, and the eye where the camera is. */
  place(pose: Pose, camera: Camera, seconds: number) {
    const { frame, model } = this;
    const here = Cartesian3.fromDegrees(pose.lon, pose.lat, pose.height);
    // Forward along the heading, then left, then up.
    const local = Transforms.eastNorthUpToFixedFrame(here);
    const rad = CesiumMath.toRadians;
    const [h, p, r] = [rad(90 - pose.heading), rad(-pose.pitch), rad(pose.roll)];
    const turn = Matrix3.multiply(
      Matrix3.fromRotationZ(h),
      Matrix3.multiply(Matrix3.fromRotationY(p), Matrix3.fromRotationX(r), new Matrix3()),
      new Matrix3(),
    );
    Matrix4.multiplyByMatrix3(local, turn, frame);
    if (model) {
      model.modelMatrix = frame;
      model.show = camera !== 'outside' && camera !== 'inside';
      model.minimumPixelSize = camera === 'flat' ? 120 : 0;
    }
    if (this.open) {
      this.open.modelMatrix = frame;
      this.open.show = camera === 'inside';
    }
    this.skin.setUniform('u_spin', (performance.now() / 1000) * -5);
    const t = performance.now() / 1000;
    this.lights.modelMatrix = frame;
    this.lights.show = camera !== 'flat' && (model?.show === true || camera === 'inside');
    for (const { lamp, light } of this.lamps) {
      const [x, y, z] = lamp.at;
      // From the file, where up is the second axis, to Cesium, where it is the third.
      light.position = new Cartesian3(x, -z, y);
      light.show = lamp.lit(t) > 0;
      const size = lamp.size * (0.75 + 0.9 * this.dark);
      light.width = light.height = size;
    }
    if (camera === 'flat' || camera === 'outside' || camera === 'free' || camera === 'inside') {
      this.at = undefined;
      return;
    }

    const goal = this.withTurn(PLACES[camera]);
    if (!this.at) [this.at, this.to] = [goal.at, goal.to];
    // Around the aircraft rather than through it: direction and distance move separately.
    const speed = seconds > 0 ? 2.6 : 1e9;
    const [a, b] = [polar(this.at), polar(goal.at)];
    const around = a.around + CesiumMath.negativePiToPi(b.around - a.around);
    this.at = fromPolar({
      around: ease(a.around, around, seconds, speed),
      over: ease(a.over, b.over, seconds, speed),
      far: ease(a.far, b.far, seconds, speed),
    });
    this.to = this.to.map((value, i) => ease(value, goal.to[i] as number, seconds, speed)) as Triple;

    const point = (place: Triple) =>
      Matrix4.multiplyByPoint(this.steady(pose, here), Cartesian3.multiplyByScalar(new Cartesian3(...place), this.length, new Cartesian3()), new Cartesian3());
    const [eye, target] = [point(this.at), point(this.to)];
    const direction = Cartesian3.normalize(Cartesian3.subtract(target, eye, new Cartesian3()), new Cartesian3());
    const sky = Cartesian3.normalize(here, new Cartesian3());
    const right = Cartesian3.cross(direction, sky, new Cartesian3());
    // Straight down there is no "up", so the nose points up in the picture.
    if (Cartesian3.magnitude(right) < 0.05) {
      const forward = Matrix4.getColumn(frame, 0, { x: 0, y: 0, z: 0, w: 0 } as never) as unknown as Point;
      Cartesian3.cross(direction, new Cartesian3(forward.x, forward.y, forward.z), right);
    }
    Cartesian3.normalize(right, right);
    const up = Cartesian3.cross(right, direction, new Cartesian3());
    this.scene.camera.setView({ destination: eye, orientation: { direction, up } });
  }

  /** Looks from a place inside, which moves with the aircraft. */
  within({ at, to, up, cockpit }: Pick<Eye, 'at' | 'to' | 'up' | 'cockpit'>) {
    if (this.open && cockpit) this.open.show = false;
    const turned = (v: Triple) =>
      Matrix4.multiplyByPointAsVector(this.frame, new Cartesian3(...v), new Cartesian3());
    this.scene.camera.setView({
      destination: Matrix4.multiplyByPoint(this.frame, new Cartesian3(...at), new Cartesian3()),
      orientation: { direction: turned(to), up: turned(up) },
    });
  }

  /** The camera keeps level while the aircraft banks. */
  private steady(pose: Pose, here: Point): Frame {
    const local = Transforms.eastNorthUpToFixedFrame(here);
    const turn = Matrix3.fromRotationZ(CesiumMath.toRadians(90 - pose.heading));
    return Matrix4.multiplyByMatrix3(local, turn, new Matrix4());
  }

  private withTurn({ at, to }: { at: Triple; to: Triple }): { at: Triple; to: Triple } {
    const { around, over, far } = this.turned;
    if (around === 0 && over === 0 && far === 1) return { at, to };
    const from = polar(at);
    const limit = Math.PI / 2 - 0.02;
    return {
      at: fromPolar({
        around: from.around + CesiumMath.toRadians(around),
        over: Math.max(-limit, Math.min(limit, from.over + CesiumMath.toRadians(over))),
        far: from.far * far,
      }),
      to,
    };
  }

  get ready() {
    return this.model?.ready ?? false;
  }

  destroy() {
    this.gone = true;
    for (const model of [this.model, this.open]) if (model) this.scene.primitives.remove(model);
    this.scene.primitives.remove(this.lights);
  }
}

const polar = ([x, y, z]: Triple) => {
  const far = Math.hypot(x, y, z);
  return { around: Math.atan2(y, x), over: Math.asin(z / far), far };
};
const fromPolar = ({ around, over, far }: { around: number; over: number; far: number }): Triple => [
  Math.cos(around) * Math.cos(over) * far,
  Math.sin(around) * Math.cos(over) * far,
  Math.sin(over) * far,
];

let drawn: HTMLCanvasElement | undefined;
/** A soft point of light. */
function glow(): HTMLCanvasElement {
  if (drawn) return drawn;
  drawn = document.createElement('canvas');
  drawn.width = drawn.height = 64;
  const pen = drawn.getContext('2d') as CanvasRenderingContext2D;
  const fade = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, strength] of [[0, 1], [0.1, 0.9], [0.22, 0.32], [0.5, 0.08], [1, 0]] as const) fade.addColorStop(at, `rgb(255 255 255 / ${strength})`);
  pen.fillStyle = fade;
  pen.fillRect(0, 0, 64, 64);
  return drawn;
}

/** The surfaces of aircraft/skin.ts, for Cesium. */
function skinShader(spots: ReturnType<typeof spotsOf>): CustomShader {
  const four = (value: readonly [number, number, number, number]) => ({ type: UniformType.VEC4, value: new Cartesian4(...value) });
  return new CustomShader({
    lightingModel: LightingModel.PBR,
    uniforms: {
      u_engine0: four(engineOf(spots, 0)),
      u_engine1: four(engineOf(spots, 1)),
      u_engine2: four(engineOf(spots, 2)),
      u_engine3: four(engineOf(spots, 3)),
      u_body: four(bodyOf(spots)),
      u_spin: { type: UniformType.FLOAT, value: 0 },
      u_night: { type: UniformType.FLOAT, value: 0 },
    },
    varyings: { v_skinNormal: VaryingType.VEC3 },
    vertexShaderText: `void vertexMain(VertexInput vsInput, inout czm_modelVertexOutput vsOutput) {
      v_skinNormal = vsInput.attributes.normalMC;
    }`,
    // Cesium stumbles over this kind of comment on a single line.
    fragmentShaderText: `${SKIN.replace(/\/\*[\s\S]*?\*\//g, '')}
    void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
      int kind = int(floor(material.emissive.r / ${TRACE.toFixed(6)}));
      vec3 n = normalize(v_skinNormal);
      Skin s = skinOf(kind, fsInput.attributes.positionMC, n, material.diffuse, u_engine0, u_engine1, u_engine2, u_engine3, u_body, u_spin, u_night);
      material.diffuse = s.color * (1.0 - s.metal);
      material.specular = mix(vec3(0.05), s.color, s.metal);
      material.roughness = s.rough;
      material.occlusion = s.open;
      material.emissive = s.glow;
      material.normalEC = normalize(czm_normal * s.normal);
    }`,
  });
}
