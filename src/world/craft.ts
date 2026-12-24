/** The aircraft itself in the landscape, and the cameras around it. */
import { lengthOf, modelOf, paintedModel } from '../aircraft/models';
import { bodyOf, engineOf, type Lamp, lampsOf, SKIN, spotsOf, TRACE } from '../aircraft/skin';
import { fittings, gearModel, standsOn } from '../aircraft/gear';
import type { Eye } from '../cabin/cabin';
import type { Outside } from './air';
import { CUT, FILM, type Shot, SHOTS, type Still, type Triple } from './shots';
import type { Flight } from '../ipc';
import {
  Axis,
  Cartesian2,
  Cartesian4,
  CustomShader,
  LightingModel,
  UniformType,
  VaryingType,
  Cartesian3,
  Cartographic,
  Math as CesiumMath,
  Matrix3,
  Matrix4,
  Model,
  type Scene,
  Transforms,
} from './cesium';

/**
 * `outside` looks out of the aircraft, `free` is moved by the user, and `film` cuts between shots by itself.
 * The rest are in shots.ts.
 */
export type Camera = 'flat' | 'inside' | 'outside' | 'film' | 'free' | Still;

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
  private readonly lamps: Lamp[];
  private readonly spots: ReturnType<typeof spotsOf>;
  private readonly length: number;
  private at: Triple | undefined;
  private to: Triple = [0, 0, 0];
  /** Angle of view, in degrees. The world sets it on its camera. */
  lens = 30;
  /** Direction to the sun, and height of the ground below. Set by the world. */
  readonly toSun = new Cartesian3(0, 0, 1);
  ground = 0;
  /** Height above the ground, in meters. Low down the landing gear is out. */
  low = 1e4;
  /** Height above the sea. Trails form in the cold far up. */
  high = 0;
  /** Lamps and trails as the eye sees them, for air.ts. */
  readonly outside: Outside = {
    ahead: new Cartesian3(1, 0, 0),
    lamps: Array.from({ length: 10 }, () => new Cartesian4()),
    trails: Array.from({ length: 4 }, () => new Cartesian4()),
  };
  private readonly openings: Triple[];
  /** From its wheels to the middle of the model. */
  readonly stands: number;
  private gear: Model | undefined;
  private small: Model | undefined;
  /** 1 when it is down, 0 when it is stowed. */
  private out = -1;
  private sunSide = 0;
  private began: number | undefined;
  private cut = 0;
  /** All that is in view has arrived. Set by the world. */
  landReady = true;
  private readonly engine: Triple | undefined;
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
    this.stands = standsOn(modelOf(flight.aircraft));
    this.lamps = lampsOf(spots);
    const [mx = 0, my = 0, mz = 0] = spots.shift;
    this.openings = spots.engines.slice(0, 4).map(([lip = 0, y = 0, z = 0, , end = 0]) => [(end || lip) + mx, -(z + mz), y + my]);
    this.spots = spots;
    const [lip = 0, y = 0, z = 0, , end = 0] = spots.engines.toSorted((a, b) => Math.abs(b[2] ?? 0) - Math.abs(a[2] ?? 0))[0] ?? [];
    const [sx = 0, sy = 0] = spots.shift;
    // The model has its height second and its right side third.
    if (spots.engines.length) this.engine = [((lip + end) / 2 || lip) + sx, Math.abs(z), y + sy].map((v) => v / this.length) as Triple;
    const fail = (error: unknown) => {
      console.error(error);
      problem("The aircraft couldn't be shown.");
    };
    this.load(flight, false).then((model) => (this.model = model), fail);
    this.load(flight, true).then((model) => (this.open = model), fail);
    const name = modelOf(flight.aircraft);
    this.loadBuilt(gearModel(name)).then((model) => (this.gear = model), console.error);
    this.loadBuilt(fittings(name)).then((model) => (this.small = model), console.error);
  }

  /** Shapes that were built by code. */
  private async loadBuilt(made: Uint8Array<ArrayBuffer> | undefined): Promise<Model | undefined> {
    if (!made) return undefined;
    const address = URL.createObjectURL(new Blob([made]));
    const model = await Model.fromGltfAsync({
      url: address,
      upAxis: Axis.Y,
      forwardAxis: Axis.X,
      environmentMapOptions: { brightness: 1.75, saturation: 0.8, atmosphereScatteringIntensity: 3, groundAlbedo: 0.4 },
    });
    model.readyEvent.addEventListener(() => URL.revokeObjectURL(address));
    model.show = false;
    model.lightColor = new Cartesian3(3.25, 3.02, 2.66);
    if (this.gone) {
      model.destroy();
      return undefined;
    }
    return this.scene.primitives.add(model) as Model;
  }

  /** Down until shortly after take-off, and again from about 600 meters before landing. It takes ten seconds. */
  private moveGear(shown: boolean, rising: boolean, seconds: number) {
    const goal = this.low < (rising ? 60 : 620) ? 1 : 0;
    this.out = this.out < 0 ? goal : Math.max(0, Math.min(1, this.out + (Math.sign(goal - this.out) * seconds) / 10));
    const { gear } = this;
    if (!gear) return;
    gear.show = shown && this.out > 0.02;
    if (!gear.show) return;
    const up = Matrix4.fromTranslation(new Cartesian3(0, 0, (1 - this.out) * 3.4));
    gear.modelMatrix = Matrix4.multiply(this.frame, up, new Matrix4());
  }
  /** Whether the flight is on its way up. Set by the world. */
  rising = true;

  private async load({ aircraft, airline }: Flight, open: boolean): Promise<Model | undefined> {
    const address = URL.createObjectURL(new Blob([await paintedModel(aircraft, airline, open)]));
    const model = await Model.fromGltfAsync({
      url: address,
      upAxis: Axis.Y,
      forwardAxis: Axis.X,
      incrementallyLoadTextures: false,
      customShader: this.skin,
      // Light from the sky and the ground. As it comes it is too dim and too blue for the side in the shade.
      environmentMapOptions: { brightness: 1.75, saturation: 0.8, atmosphereScatteringIntensity: 3, groundAlbedo: 0.4 },
    });
    model.readyEvent.addEventListener(() => URL.revokeObjectURL(address));
    if (this.gone) {
      model.destroy();
      return undefined;
    }
    model.show = false;
    // The landscape is lit by photographs. The aircraft needs more light to match them.
    model.lightColor = new Cartesian3(3.25, 3.02, 2.66);
    return this.scene.primitives.add(model) as Model;
  }

  /** The outer engine on that side, or where a propeller would be. */
  private engineOn(side: number): Triple {
    const [x, y, z] = this.engine ?? [0.08, 0.15, 0.06];
    return [x, y * side, z];
  }

  turnBy(dx: number, dy: number) {
    this.turned.around -= dx * 0.25;
    this.turned.over = Math.max(-60, Math.min(70, this.turned.over + dy * 0.2));
  }

  zoomBy(share: number) {
    this.turned.far = Math.max(0.3, Math.min(8, this.turned.far * share));
  }

  /** How dark it is outside, from 0 to 1, for the windows and the lamps. */
  set night(share: number) {
    this.skin.setUniform('u_night', share);
    this.dark = share;
  }
  private dark = 0;
  /** How much of the sun is above the horizon, from 0 to 1. */
  sun = 1;

  /** Back to how a camera is meant to be, when another one is chosen. */
  reset() {
    this.turned = { around: 0, over: 0, far: 1 };
    this.began = undefined;
    this.cut = 0;
    this.sunSide = 0;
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
      model.minimumPixelSize = camera === 'flat' ? 104 : 0;
    }
    if (this.small) {
      this.small.modelMatrix = frame;
      this.small.show = camera !== 'outside' && camera !== 'inside' && camera !== 'flat';
    }
    if (this.open) {
      this.open.modelMatrix = frame;
      this.open.show = camera === 'inside';
    }
    this.moveGear(camera !== 'outside' && camera !== 'inside' && camera !== 'flat', this.rising, seconds);
    this.skin.setUniform('u_spin', (performance.now() / 1000) * -5);
    const t = performance.now() / 1000;
    const strobe = this.lamps[3]?.lit(t) ?? 0;
    const beacon = this.lamps[5]?.lit(t) ?? 0;
    // On a map it is a sign rather than an aircraft, and has no lamps.
    const lamps = camera === 'flat' ? 0 : 0.5 + 0.5 * this.dark;
    // Up high less light comes back from above and below, and a photographer opens the lens a little.
    const open = 1 + 0.3 * Math.min(1, this.low / 9000);
    for (const each of [model, this.open, this.gear, this.small]) if (each) {
        // Hardly any light comes from a night sky.
        const sky = 1 - 0.93 * this.dark;
        if (each.imageBasedLighting.imageBasedLightingFactor.x !== sky) each.imageBasedLighting.imageBasedLightingFactor = new Cartesian2(sky, sky);
        each.lightColor = new Cartesian3(3.25 * open * this.sun, 3.02 * open * this.sun ** 1.15, 2.66 * open * this.sun ** 1.45);
      }
    this.skin.setUniform('u_map', camera === 'flat' ? 1 : 0);
    this.skin.setUniform('u_lit', new Cartesian4(1, strobe, beacon, lamps));
    if (camera === 'flat' || camera === 'outside' || camera === 'free' || camera === 'inside') {
      this.at = undefined;
      if (camera !== 'inside') this.shine(camera);
      return;
    }

    const now = performance.now() / 1000;
    const steady = this.steady(pose, here);
    // From the side that the sun is on, as any photographer would.
    const sun = Matrix4.getColumn(steady, 1, new Cartesian4());
    const lit = sun.x * this.toSun.x + sun.y * this.toSun.y + sun.z * this.toSun.z;
    // Not back and forth when the sun is right ahead or behind.
    if (this.sunSide === 0 || lit * this.sunSide < -0.3) this.sunSide = lit < 0 ? -1 : 1;
    let shot: Shot = camera === 'film' ? (FILM[0] as Shot) : SHOTS[camera];
    let moved = 0;
    if (camera === 'film') {
      // It doesn't cut away from a landscape that is still arriving, as the next one would have to begin again.
      this.began ??= now;
      const long = now - this.began;
      if (long > CUT && (this.landReady || long > CUT * 1.8)) {
        this.cut = (this.cut + 1) % FILM.length;
        this.began = now;
        this.at = undefined;
      }
      shot = FILM[this.cut] as Shot;
      moved = Math.min(CUT, now - this.began) - CUT / 2;
    } else this.began = undefined;
    const side = this.sunSide;
    const mirror = ([x, y, z]: Triple): Triple => [x, y * side, z];
    const drift = shot.drift ?? [0, 0, 0];
    let at = mirror(shot.at.map((value, i) => value + ((drift[i] as number) * moved) / 10) as Triple);
    let to = mirror(shot.to);
    if (shot.engine) {
      const center = this.engineOn(side);
      to = center;
      at = [center[0] + (at[0] as number), center[1] + (at[1] as number), center[2] + (at[2] as number)];
    }
    if (camera === 'orbit') at = fromPolar({ ...polar(at), around: polar(at).around + now * 0.05 });
    const goal = this.withTurn({ at, to });
    if (!this.at) [this.at, this.to, this.lens] = [goal.at, goal.to, shot.lens];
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
    this.lens = ease(this.lens, shot.lens, seconds, speed);

    const point = (place: Triple) =>
      Matrix4.multiplyByPoint(steady, Cartesian3.multiplyByScalar(new Cartesian3(...place), this.length, new Cartesian3()), new Cartesian3());
    // Held by hand, in another aircraft: it is never quite still.
    const sway = (rate: number, late: number) => Math.sin(now * rate + late) + 0.5 * Math.sin(now * rate * 2.3 + late * 2);
    const shake = this.lens * 0.00009 * Math.hypot(...this.at);
    const [eye, target] = [
      point([this.at[0] + sway(0.21, 0) * 0.006, this.at[1] + sway(0.17, 2) * 0.006, this.at[2] + sway(0.26, 4) * 0.006]),
      point([this.to[0] + sway(0.7, 1) * shake, this.to[1], this.to[2] + sway(0.9, 3) * shake]),
    ];
    // Never under the ground.
    const level = Cartographic.fromCartesian(eye);
    if (level.height < this.ground + 2.2) Cartesian3.fromRadians(level.longitude, level.latitude, this.ground + 2.2, undefined, eye);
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
    this.shine(camera);
  }

  /** What shines and what trails behind, from where the eye is now. */
  private shine(view: Camera) {
    const { outside, frame, spots } = this;
    const eye = this.scene.camera.positionWC;
    const t = performance.now() / 1000;
    Matrix4.multiplyByPointAsVector(frame, Cartesian3.UNIT_X, outside.ahead);
    const left = Matrix4.multiplyByPointAsVector(frame, Cartesian3.UNIT_Y, new Cartesian3());
    const from = (at: Triple) => Cartesian3.subtract(Matrix4.multiplyByPoint(frame, new Cartesian3(...at), new Cartesian3()), eye, new Cartesian3());
    const set = (into: InstanceType<typeof Cartesian4> | undefined, at: Triple, power: (toEye: Point) => number) => {
      if (!into) return;
      const rel = from(at);
      const toEye = Cartesian3.negate(Cartesian3.normalize(rel, new Cartesian3()), new Cartesian3());
      Cartesian4.fromElements(rel.x, rel.y, rel.z, view === 'flat' ? 0 : power(toEye), into);
    };
    // By day one hardly sees them, but the strobes.
    const day = 1 - this.dark;
    const steady = 0.9 - 0.62 * day;
    const place = (lamp: Lamp | undefined): Triple => (lamp ? [lamp.at[0], -lamp.at[2], lamp.at[1]] : [0, 0, 0]);
    const { lamps } = this;
    const lit = (i: number) => lamps[i]?.lit(t) ?? 0;
    const ahead = (toEye: Point) => Cartesian3.dot(toEye, outside.ahead);
    const aside = (toEye: Point) => Cartesian3.dot(toEye, left);
    const soft = (x: number) => Math.max(0, Math.min(1, x * 8 + 0.5));
    // Red and green show from straight ahead to 20 degrees behind the wing, white to the rear, as the rules ask.
    set(outside.lamps[0], place(lamps[0]), (e) => steady * soft(aside(e) + 0.02) * soft(ahead(e) + 0.34));
    set(outside.lamps[1], place(lamps[1]), (e) => steady * soft(0.02 - aside(e)) * soft(ahead(e) + 0.34));
    set(outside.lamps[2], place(lamps[2]), (e) => steady * soft(-0.34 - ahead(e)));
    const strobe = (2.6 - 1.5 * day) * lit(3);
    set(outside.lamps[3], place(lamps[3]), () => strobe);
    set(outside.lamps[4], place(lamps[4]), () => strobe);
    set(outside.lamps[5], place(lamps[2]), (e) => strobe * soft(0.3 - ahead(e)));
    const beacon = (1.7 - 0.9 * day) * lit(5);
    set(outside.lamps[6], place(lamps[5]), () => beacon);
    set(outside.lamps[7], place(lamps[6]), () => beacon);
    // Below 3,000 meters the landing lights are on, in the roots of the wings.
    const low = Math.max(0, Math.min(1, (3050 - this.low) / 200));
    const root = [this.length * 0.09, Math.max(spots.wide, 1.4) * 1.35, (spots.belly + (spots.shift[1] ?? 0)) * 0.55] as const;
    for (const [i, side] of [1, -1].entries())
      set(outside.lamps[8 + i], [root[0], root[1] * side, root[2]], (e) => low * (0.25 + 0.75 * this.dark) * (0.04 + 3.2 * Math.max(0, ahead(e)) ** 14));
    const cold = Math.max(0, Math.min(1, (this.high - 8300) / 1100));
    outside.trails.forEach((into, i) => {
      const at = this.openings[i];
      if (at) set(into, at, () => cold * 0.94);
      else into.w = 0;
    });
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
    this.shine('inside');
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
    const { scene } = this;
    for (const model of [this.model, this.open, this.gear, this.small]) {
      if (!model) continue;
      // Its reflections are worked out over several frames. Taken away in the middle of that, Cesium would stop.
      model.show = false;
      model.environmentMapManager.enabled = false;
      setTimeout(() => !scene.isDestroyed() && scene.primitives.remove(model), 1500);
    }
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

/** The surfaces of aircraft/skin.ts, for Cesium. */
function skinShader(spots: ReturnType<typeof spotsOf>): CustomShader {
  const four = (value: readonly [number, number, number, number]) => ({ type: UniformType.VEC4, value: new Cartesian4(...value) });
  const three = ([x = 0, y = 0, z = 0]: number[]) => ({ type: UniformType.VEC3, value: new Cartesian3(x, y, z) });
  return new CustomShader({
    lightingModel: LightingModel.PBR,
    uniforms: {
      u_engine0: four(engineOf(spots, 0)),
      u_engine1: four(engineOf(spots, 1)),
      u_engine2: four(engineOf(spots, 2)),
      u_engine3: four(engineOf(spots, 3)),
      u_body: four(bodyOf(spots)),
      u_tip: three(spots.tip),
      u_tail: three(spots.tail),
      u_top: three([(spots.nose + (spots.tail[0] ?? 0)) / 2 + 2, spots.top, 0]),
      u_belly: three([(spots.nose + (spots.tail[0] ?? 0)) / 2 + 2, spots.belly, 0]),
      u_map: { type: UniformType.FLOAT, value: 0 },
      u_lit: { type: UniformType.VEC4, value: new Cartesian4(1, 0, 0, 0.5) },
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
      // The whitest paint returns about four fifths of the light. More, and it has no shape in the sun.
      material.diffuse = s.color * 0.82 * (1.0 - s.metal);
      material.specular = mix(vec3(0.05), s.color, s.metal);
      material.roughness = s.rough;
      material.occlusion = s.open;
      vec3 p = fsInput.attributes.positionMC;
      float far = length(fsInput.attributes.positionEC);
      vec3 tip = vec3(u_tip.xy, p.z < 0.0 ? -u_tip.z : u_tip.z);
      vec3 side = p.z < 0.0 ? vec3(1.0, 0.08, 0.04) : vec3(0.05, 1.0, 0.28);
      vec3 lamps = skinLamp(p, tip, side, u_lit.x, far) + skinLamp(p, tip, vec3(0.9, 0.95, 1.0), u_lit.y * 2.5, far * 1.8)
        + skinLamp(p, u_tail, vec3(1.0), u_lit.x, far) + (skinLamp(p, u_top, vec3(1.0, 0.05, 0.02), u_lit.z, far * 1.4) + skinLamp(p, u_belly, vec3(1.0, 0.05, 0.02), u_lit.z, far * 1.4));
      material.emissive = s.glow + lamps * u_lit.w;
      // Lacquer mirrors the sky where it is seen at a flat angle. That bright edge sets a real aircraft off the sky.
      vec3 facing = normalize(czm_normal * s.normal) * (gl_FrontFacing ? 1.0 : -1.0);
      float edge = pow(1.0 - clamp(dot(facing, -normalize(fsInput.attributes.positionEC)), 0.0, 1.0), 5.0);
      float up = 0.5 + 0.5 * dot(facing, czm_viewRotation * normalize(czm_viewerPositionWC));
      material.emissive += mix(vec3(0.16, 0.19, 0.20), vec3(0.42, 0.56, 0.74), up) * edge * 0.42 * s.open * (1.0 - s.rough) * (1.0 - 0.95 * u_night);
      // Light that comes back up from ground and clouds, which a photograph from below always shows.
      material.emissive += s.color * (1.0 - s.metal) * vec3(0.10, 0.11, 0.115) * smoothstep(0.42, 0.0, up) * s.open * (1.0 - 0.95 * u_night);
      // On a map it is seen as if lit from everywhere.
      material.emissive += s.color * 0.62 * u_map;
      // The moon and the lights of the land.
      float moon = max(dot(facing, czm_viewRotation * normalize(normalize(czm_viewerPositionWC) + vec3(0.5, -0.4, 0.1))), 0.0);
      material.emissive += s.color * (vec3(0.0030, 0.0036, 0.0050) + vec3(0.0150, 0.0170, 0.0220) * moon * moon + vec3(0.0060, 0.0045, 0.0030) * (1.0 - up)) * u_night * (1.0 - u_map);
      // Lamps on the tailplane light the emblem on the fin, and others the root of the wing with the side beside it.
      float fin = smoothstep(u_top.y - 0.2, u_top.y + 0.6, p.y) * (1.0 - smoothstep(0.9, 1.4, abs(p.z))) * smoothstep(11.0, 7.0, p.x - u_tail.x);
      float over = (p.y - u_top.y) / max(u_body.y * 3.2, 1.0);
      material.emissive += s.color * vec3(1.0, 0.95, 0.86) * fin * (0.34 * exp(-pow((over - 0.40) * 1.5, 2.0)) + 0.03) * u_night * (1.0 - u_map);
      float beside = exp(-pow((p.x - u_top.x - 5.0) / 9.0, 2.0)) * (kind == 0 ? smoothstep(0.1, 0.8, abs(n.z)) * 0.5 : 0.30 * smoothstep(12.0, 3.0, abs(p.z)));
      material.emissive += s.color * vec3(1.0, 0.94, 0.84) * beside * 0.10 * u_night * (1.0 - u_map);
      if (kind == 0 && !gl_FrontFacing) {
        // Hairlines between triangles show the far wall from inside. It has the same colors, but no light.
        material.emissive = material.diffuse * 0.6 * (1.0 - 0.95 * u_night);
        material.diffuse *= 0.0;
        material.specular *= 0.0;
      }
      material.normalEC = normalize(czm_normal * s.normal) * (gl_FrontFacing ? 1.0 : -1.0);
    }`,
  });
}
