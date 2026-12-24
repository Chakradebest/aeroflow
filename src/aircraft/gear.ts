/**
 * Landing gear, built by code: a leg, a drag brace, a bogie and wheels where the makers' drawings have them.
 * The open models are flown without theirs. Where everything stands comes from tools/aircraft/gear.py.
 */
import GEAR from './gear.json';
import { spotsOf } from './skin';

interface Leg {
  x: number;
  /** To the left. */
  side: number;
  radius: number;
  wheels: number;
  axles: number[];
  /** Where it goes into the aircraft. */
  top: number;
}
interface Points {
  ground: number;
  legs: Leg[];
  /** Along, and how high the skin is there. The second of each is for the beacon. */
  roof: number[][];
  below: number[][];
  /** Along, to the left, and up. */
  probes: number[][];
}
const all = GEAR as Record<string, Points>;
/** How far the ground is below the middle of the model, standing. */
export const standsOn = (model: string): number => -(all[model]?.ground ?? -4);

type V = [number, number, number];
interface Shape {
  points: number[];
  faces: number[];
}
const AROUND = 26;

/** A body turned around an axis from a in direction d. The profile is [along, wide]. */
function turned(shape: Shape, a: V, d: V, profile: [number, number][]) {
  const other: V = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const cross = (p: V, q: V): V => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const unit = (p: V): V => {
    const l = Math.hypot(...p) || 1;
    return [p[0] / l, p[1] / l, p[2] / l];
  };
  const u = unit(cross(d, other));
  const w = cross(d, u);
  for (let i = 1; i < profile.length; i++) {
    const [[s0, r0], [s1, r1]] = [profile[i - 1], profile[i]] as [[number, number], [number, number]];
    const long = Math.hypot(s1 - s0, r1 - r0) || 1;
    const [ns, nr] = [-(r1 - r0) / long, (s1 - s0) / long];
    const first = shape.points.length / 6;
    for (let k = 0; k <= AROUND; k++) {
      const [c, s] = [Math.cos((k / AROUND) * 2 * Math.PI), Math.sin((k / AROUND) * 2 * Math.PI)];
      for (const [along, wide] of [[s0, r0], [s1, r1]] as const)
        for (let axis = 0; axis < 6; axis++) {
          const e = axis % 3;
          const out = (u[e] as number) * c + (w[e] as number) * s;
          shape.points.push(axis < 3 ? (a[e] as number) + (d[e] as number) * along + out * wide : (d[e] as number) * ns + out * nr);
        }
    }
    for (let k = 0; k < AROUND; k++) {
      const f = first + k * 2;
      shape.faces.push(f, f + 2, f + 1, f + 1, f + 2, f + 3);
    }
  }
}
function tube(shape: Shape, a: V, b: V, r: number) {
  const d: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = Math.hypot(...d);
  turned(shape, a, [d[0] / l, d[1] / l, d[2] / l], [[0, 0], [0, r], [l, r], [l, 0]]);
}

/** A model of its own in the coordinates of the aircraft: x forward, y up, z to the right. */
export function gearModel(model: string): Uint8Array<ArrayBuffer> | undefined {
  const gear = all[model];
  if (!gear) return undefined;
  const [rubber, metal, paint]: [Shape, Shape, Shape] = [
    { points: [], faces: [] },
    { points: [], faces: [] },
    { points: [], faces: [] },
  ];
  for (const { x, side, radius: r, wheels, axles, top } of gear.legs) {
    const z = -side;
    const hub = gear.ground + r;
    const wide = r * 0.62;
    const apart = r * (side || axles.length > 1 ? 1.02 : 0.88);
    for (const dx of axles) {
      const at = (k: number): V => [x + dx, hub, z + k];
      tube(metal, at(-apart), at(apart), r * 0.13);
      for (const k of wheels === 2 ? [-apart, apart] : [0]) {
        // A tire with rounded shoulders and grooves, around a wheel that lies deeper.
        const t: [number, number][] = [[0.0, 0.56], [0.02, 0.72], [0.1, 0.88], [0.22, 0.97], [0.36, 1], [0.38, 0.975], [0.4, 1], [0.6, 1], [0.62, 0.975], [0.64, 1], [0.78, 0.97], [0.9, 0.88], [0.98, 0.72], [1, 0.56]];
        turned(rubber, at(k - wide / 2), [0, 0, 1], t.map(([s, w]) => [s * wide, w * r]));
        turned(metal, at(k - wide / 2), [0, 0, 1], [[0.1 * wide, 0], [0.04 * wide, 0.16 * r], [0.2 * wide, 0.2 * r], [0.24 * wide, 0.46 * r], [0.02 * wide, 0.57 * r], [0.98 * wide, 0.57 * r], [0.76 * wide, 0.46 * r], [0.8 * wide, 0.2 * r], [0.96 * wide, 0.16 * r], [0.9 * wide, 0]]);
      }
    }
    const [from, to] = [Math.max(...axles), Math.min(...axles)];
    if (axles.length > 1) tube(paint, [x + from + r * 0.2, hub, z], [x + to - r * 0.2, hub, z], r * 0.2);
    const tall = top - hub;
    // A polished piston out of a painted cylinder, a drag brace and a side stay.
    tube(metal, [x, hub, z], [x, hub + tall * 0.5, z], r * 0.17);
    tube(paint, [x, hub + tall * 0.36, z], [x, top, z], r * 0.27);
    tube(paint, [x, hub + tall * 0.42, z], [x + tall * 0.42, top, z], r * 0.1);
    if (side) tube(paint, [x, hub + tall * 0.45, z], [x, top, z - Math.sign(z) * tall * 0.4], r * 0.1);
    // Torque links behind the piston.
    tube(paint, [x - r * 0.2, hub + tall * 0.1, z], [x - r * 0.62, hub + tall * 0.24, z], r * 0.07);
    tube(paint, [x - r * 0.62, hub + tall * 0.24, z], [x - r * 0.22, hub + tall * 0.4, z], r * 0.07);
  }
  return packed([
    [rubber, [0.018, 0.018, 0.02], 0, 0.86],
    [metal, [0.5, 0.52, 0.54], 0.85, 0.38],
    [paint, [0.62, 0.64, 0.65], 0, 0.45],
  ]);
}

/** Small things that a photograph shows and the open models leave out: aerials, probes, beacons, strakes and wicks. */
export function fittings(model: string): Uint8Array<ArrayBuffer> | undefined {
  const points = all[model];
  if (!points) return undefined;
  const { wide, shift, engines } = spotsOf(model);
  const [sx = 0, sy = 0, sz = 0] = shift;
  const [white, metal, red]: [Shape, Shape, Shape] = [
    { points: [], faces: [] },
    { points: [], faces: [] },
    { points: [], faces: [] },
  ];
  /** A swept blade, thin like a fin. */
  const blade = (x: number, y: number, way: 1 | -1, high: number) => {
    const [a, b, c, d]: V[] = [[x, y - way * 0.06, 0], [x - high * 0.95, y - way * 0.06, 0], [x - high * 1.05, y + way * high, 0], [x - high * 0.6, y + way * high, 0]];
    for (const side of [1, -1]) {
      const first = white.points.length / 6;
      for (const [i, p] of ([a, b, c, d] as V[]).entries()) white.points.push(p[0], p[1], side * (i < 2 ? 0.035 : 0.012), 0, 0, side);
      white.faces.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  };
  for (const [i, [x = 0, y = 0]] of points.roof.entries()) if (i !== 1) blade(x, y, 1, 0.36);
  for (const [i, [x = 0, y = 0]] of points.below.entries()) if (i !== 1) blade(x, y, -1, 0.34);
  // Beacons in their glass, on the roof and below.
  for (const [[x = 0, y = 0] = [], way] of [[points.roof[1], 1], [points.below[1], -1]] as const)
    turned(red, [x, y - way * 0.02, 0], [0, way, 0], [[0, 0.1], [0.07, 0.09], [0.12, 0.05], [0.135, 0]]);
  // Two probes on each side of the nose, which measure how fast the air comes.
  for (const [x = 0, out = 0, y = 0] of points.probes)
    for (const side of [1, -1]) {
      const z = side * (out + 0.13);
      tube(metal, [x, y, side * (out - 0.03)], [x + 0.03, y, z], 0.016);
      tube(metal, [x + 0.03, y, z], [x + 0.24, y, z], 0.013);
    }
  // Strakes on the inner side of the cowls keep the air on the wing.
  for (const [lip = 0, y = 0, z = 0, r = 0, end = 0] of engines) {
    if (Math.abs(z) < wide * 1.4) continue;
    const inner = -Math.sign(z);
    const turn = 0.72;
    const [oy, oz] = [Math.cos(turn), Math.sin(turn) * inner];
    const x = lip + (end - lip) * 0.34;
    for (const side of [1, -1]) {
      const first = white.points.length / 6;
      for (const [dx, h] of [[0, 1.12], [-r * 1.15, 1.12], [-r * 1.1, 1.46], [-r * 0.45, 1.4]] as const)
        white.points.push(x + dx + sx, y + sy + oy * r * h - oz * side * 0.012, z + sz + oz * r * h + oy * side * 0.012, 0, -oz * side, oy * side);
      white.faces.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  }
  return packed([
    [white, [0.8, 0.81, 0.82], 0, 0.4],
    [metal, [0.45, 0.46, 0.48], 0.9, 0.35],
    [red, [0.55, 0.02, 0.015], 0, 0.15],
  ]);
}

/** Writes shapes as a GLB file. */
function packed(parts: [Shape, V, number, number][]): Uint8Array<ArrayBuffer> {
  const views: object[] = [];
  const accessors: object[] = [];
  const primitives: object[] = [];
  const pieces: { at: number; data: Float32Array | Uint32Array }[] = [];
  let end = 0;
  const add = (data: Float32Array | Uint32Array, more: object) => {
    views.push({ buffer: 0, byteOffset: end, byteLength: data.byteLength, ...more });
    pieces.push({ at: end, data });
    end += data.byteLength;
  };
  parts.forEach(([{ points, faces }], material) => {
    const [low, high]: [V, V] = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]];
    for (let i = 0; i < points.length; i += 6)
      for (const axis of [0, 1, 2] as const) {
        low[axis] = Math.min(low[axis], Math.fround(points[i + axis] as number));
        high[axis] = Math.max(high[axis], Math.fround(points[i + axis] as number));
      }
    const [view, first, count] = [views.length, accessors.length, points.length / 6];
    add(new Float32Array(points), { byteStride: 24, target: 34962 });
    add(new Uint32Array(faces), { target: 34963 });
    accessors.push(
      { bufferView: view, componentType: 5126, count, type: 'VEC3', min: low, max: high },
      { bufferView: view, byteOffset: 12, componentType: 5126, count, type: 'VEC3' },
      { bufferView: view + 1, componentType: 5125, count: faces.length, type: 'SCALAR' },
    );
    primitives.push({ attributes: { POSITION: first, NORMAL: first + 1 }, indices: first + 2, material });
  });
  const text = new TextEncoder().encode(
    JSON.stringify({
      asset: { version: '2.0' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: 'gear', mesh: 0 }],
      meshes: [{ primitives }],
      materials: parts.map(([, color, metal, rough]) => ({
        doubleSided: true,
        pbrMetallicRoughness: { baseColorFactor: [...color, 1], metallicFactor: metal, roughnessFactor: rough },
      })),
      accessors,
      bufferViews: views,
      buffers: [{ byteLength: end }],
    }),
  );
  const words = Math.ceil(text.length / 4) * 4;
  const made = new Uint8Array(28 + words + end);
  const out = new DataView(made.buffer);
  [0x46546c67, 2, made.length, words, 0x4e4f534a].forEach((value, i) => out.setUint32(i * 4, value, true));
  made.fill(32, 20, 20 + words);
  made.set(text, 20);
  out.setUint32(20 + words, end, true);
  out.setUint32(24 + words, 0x004e4942, true);
  for (const { at, data } of pieces) made.set(new Uint8Array(data.buffer), 28 + words + at);
  return made;
}
