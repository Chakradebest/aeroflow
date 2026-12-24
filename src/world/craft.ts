/** The aircraft itself in the landscape, and the cameras around it. */
import { lengthOf, paintedModel } from '../aircraft/models';
import type { Eye } from '../cabin/cabin';
import type { Flight } from '../ipc';
import {
  Axis,
  Cartesian3,
  Math as CesiumMath,
  Matrix3,
  Matrix4,
  Model,
  type Scene,
  Transforms,
} from './cesium';

export type Camera = 'inside' | 'outside' | 'follow' | 'rear' | 'front' | 'side' | 'wing' | 'above' | 'orbit' | 'free';

/**
 * Where a camera stands and what it looks at, in lengths of the aircraft: forward, left, up.
 * `outside` looks out of the aircraft, and `free` is moved by the user.
 */
const PLACES: Record<Exclude<Camera, 'inside' | 'outside' | 'free'>, { at: Triple; to: Triple }> = {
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
      // Light from the sky and the ground. As it comes it is too dim and too blue for the side in the shade.
      environmentMapOptions: { brightness: 2.4, saturation: 0.55, atmosphereScatteringIntensity: 3, groundAlbedo: 0.4 },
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
    }
    if (this.open) {
      this.open.modelMatrix = frame;
      this.open.show = camera === 'inside';
    }
    if (camera === 'outside' || camera === 'free' || camera === 'inside') {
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
