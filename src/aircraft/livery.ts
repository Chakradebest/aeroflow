/**
 * Paint. Every pair of a type and an airline has two pictures, made by tools/aircraft/paint.py after
 * photographs: the colors as worn, without names and emblems, because those are trademarks.
 */
import PAINTS from './paints.json';
import { KINDS, TRACE } from './skin';

/** Airlines whose colors a model is painted in. */
export const paintsOf = (model: string): readonly string[] => (PAINTS as Record<string, string[]>)[model] ?? [];

/** Where the pictures are: of the fuselage, and of everything else. White if the airline doesn't fly the type. */
export function picturesOf(model: string, airline: string): [string, string] {
  const name = paintsOf(model).includes(airline) ? airline.toLowerCase() : 'plain';
  return [`/aircraft/paint/${model}-${name}-hull.webp`, `/aircraft/paint/${model}-${name}-parts.webp`];
}

const JSON_CHUNK = 0x4e4f534a;
const BINARY_CHUNK = 0x004e4942;
const padded = (length: number) => Math.ceil(length / 4) * 4;

/**
 * Puts the two pictures into a model. Its materials "hull" and "parts" wear them. The shape is left alone,
 * except that `open` leaves out the hull and the glass, for looking out of its windows.
 */
export function paint(model: ArrayBuffer, pictures: [ArrayBuffer, ArrayBuffer], open = false, engines: number[][] = []): Uint8Array<ArrayBuffer> {
  const view = new DataView(model);
  if (view.byteLength < 28 || view.getUint32(0, true) !== 0x46546c67) throw new Error('Not a GLB model');
  const length = view.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(model, 20, length)));
  const binary = new Uint8Array(model, 28 + length, view.getUint32(20 + length, true));

  let end = padded(binary.length);
  const starts = pictures.map((picture) => {
    const start = end;
    end += padded(picture.byteLength);
    return start;
  });
  gltf.bufferViews ??= [];
  pictures.forEach((picture, index) => {
    gltf.bufferViews.push({ buffer: 0, byteOffset: starts[index], byteLength: picture.byteLength });
  });
  const first = gltf.bufferViews.length - 2;
  gltf.buffers[0].byteLength = end;
  gltf.images = [0, 1].map((index) => ({ bufferView: first + index, mimeType: 'image/webp' }));
  // Smooth from near and far, and no repeating.
  gltf.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }];
  gltf.textures = [0, 1].map((source) => ({ sampler: 0, extensions: { EXT_texture_webp: { source } } }));
  for (const list of ['extensionsUsed', 'extensionsRequired']) gltf[list] = [...new Set([...(gltf[list] ?? []), 'EXT_texture_webp'])];
  for (const material of gltf.materials ?? []) {
    const index = ['hull', 'parts'].indexOf(material.name);
    // skin.ts reads this back, because a shader doesn't see names.
    const kind = (KINDS as readonly string[]).indexOf(material.name);
    // Some thin parts of the open models face one way only, and would vanish from behind.
    material.doubleSided = true;
    material.emissiveFactor = [Math.max(kind, 0) * TRACE + TRACE / 2, 0, 0];
    if (index >= 0)
      material.pbrMetallicRoughness = { ...material.pbrMetallicRoughness, baseColorFactor: [1, 1, 1, 1], baseColorTexture: { index } };
  }
  if (engines.some((engine) => engine[6] === 2))
    for (const mesh of gltf.meshes ?? [])
      mesh.primitives = mesh.primitives.filter(({ material }: { material: number }) => gltf.materials?.[material]?.name !== 'fan');
  if (engines.length) end = addPipes(gltf, engines, end);
  const pipes = engines.length ? pipeOf(engines) : undefined;
  if (open)
    for (const mesh of gltf.meshes ?? []) {
      const kept = mesh.primitives.filter(({ material }: { material: number }) => !['hull', 'glass'].includes(gltf.materials?.[material]?.name));
      mesh.primitives = kept;
    }
  // A mesh without any parts is not allowed.
  for (const node of gltf.nodes ?? []) if (gltf.meshes?.[node.mesh]?.primitives.length === 0) delete node.mesh;
  if (gltf.meshes?.some((mesh: { primitives: unknown[] }) => !mesh.primitives.length)) {
    const left = gltf.meshes.map((mesh: { primitives: unknown[] }) => mesh.primitives.length > 0);
    for (const node of gltf.nodes) if (node.mesh !== undefined) node.mesh = left.slice(0, node.mesh).filter(Boolean).length;
    gltf.meshes = gltf.meshes.filter((_: unknown, index: number) => left[index]);
  }

  const text = new TextEncoder().encode(JSON.stringify(gltf));
  const words = padded(text.length);
  const made = new Uint8Array(28 + words + end);
  const out = new DataView(made.buffer);
  out.setUint32(0, 0x46546c67, true);
  out.setUint32(4, 2, true);
  out.setUint32(8, made.length, true);
  out.setUint32(12, words, true);
  out.setUint32(16, JSON_CHUNK, true);
  made.fill(32, 20, 20 + words);
  made.set(text, 20);
  out.setUint32(20 + words, end, true);
  out.setUint32(24 + words, BINARY_CHUNK, true);
  made.set(binary, 28 + words);
  pictures.forEach((picture, index) => made.set(new Uint8Array(picture), 28 + words + (starts[index] ?? 0)));
  if (pipes) {
    made.set(new Uint8Array(pipes.points.buffer), 28 + words + pipes.start(end));
    made.set(new Uint8Array(pipes.faces.buffer), 28 + words + pipes.start(end) + pipes.points.byteLength);
  }
  return made;
}

const AROUND = 28;
/** Profile of a hot pipe in radii: how far behind the end of the cowl, and how wide. From the inside out. */
const PROFILE = [[-1.5, 1.0], [-1.5, 0.74], [-0.5, 0.72], [0.12, 0.62], [0.72, 0.46], [0.72, 0.41], [0.2, 0.4], [0.2, 0.05]] as const;

/** A fan with its spinner, as distance behind the opening and how wide, from the tip outward. */
const FAN = [[0.28, 0.0], [0.42, 0.13], [0.62, 0.27], [0.66, 0.3], [0.62, 1.04]] as const;

/** Pipes and fans for engines whose open model has none, so that nobody looks through them. */
function pipeOf(engines: number[][]) {
  const points: number[] = [];
  const faces: number[] = [];
  const lathe = (profile: readonly (readonly [number, number])[], y: number, z: number, radius: number, end: number) => {
    for (let i = 1; i < profile.length; i++) {
      const [from, to] = [profile[i - 1], profile[i]] as [readonly [number, number], readonly [number, number]];
      const [back, out] = [to[0] - from[0], to[1] - from[1]];
      const length = Math.hypot(back, out) || 1;
      const first = points.length / 6;
      for (let k = 0; k <= AROUND; k++) {
        const turn = (k / AROUND) * 2 * Math.PI;
        const [c, s] = [Math.cos(turn), Math.sin(turn)];
        // Outward from the profile, which runs backward along the pipe.
        const [nx, nr] = [out / length, back / length];
        for (const [behind, wide] of [from, to]) points.push(end - behind * radius, y + c * wide * radius, z + s * wide * radius, nx, nr * c, nr * s);
      }
      for (let k = 0; k < AROUND; k++) {
        const a = first + k * 2;
        faces.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
    }
  };
  for (const [lip = 0, y = 0, z = 0, radius = 1, end = 0, pipe, fan] of engines) {
    if (pipe === 0) lathe(PROFILE, y, z, radius, end);
    if (fan !== 1) lathe(FAN, y, z, radius, lip);
  }
  const [list, order] = [new Float32Array(points), new Uint16Array(faces)];
  const whole = padded(list.byteLength + order.byteLength);
  return { points: list, faces: order, whole, start: (end: number) => end - whole };
}

/** Describes the pipes in the model. Returns the new length of its data. */
// biome-ignore lint/suspicious/noExplicitAny: a description is whatever the file says.
function addPipes(gltf: any, engines: number[][], start: number): number {
  const { points, faces, whole } = pipeOf(engines);
  const count = points.length / 6;
  const view = gltf.bufferViews.length;
  gltf.bufferViews.push(
    { buffer: 0, byteOffset: start, byteLength: points.byteLength, byteStride: 24, target: 34962 },
    { buffer: 0, byteOffset: start + points.byteLength, byteLength: faces.byteLength, target: 34963 },
  );
  const [low, high] = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]];
  for (let i = 0; i < count; i++)
    for (const axis of [0, 1, 2]) {
      const at = points[i * 6 + axis] as number;
      low[axis] = Math.min(low[axis] as number, at);
      high[axis] = Math.max(high[axis] as number, at);
    }
  const first = gltf.accessors.length;
  gltf.accessors.push(
    { bufferView: view, componentType: 5126, count, type: 'VEC3', min: low, max: high },
    { bufferView: view, byteOffset: 12, componentType: 5126, count, type: 'VEC3' },
    { bufferView: view + 1, componentType: 5123, count: faces.length, type: 'SCALAR' },
  );
  let material = gltf.materials.findIndex((one: { name: string }) => one.name === 'fan');
  if (material < 0)
    material = gltf.materials.push({ name: 'fan', doubleSided: true, emissiveFactor: [KINDS.indexOf('fan') * TRACE + TRACE / 2, 0, 0], pbrMetallicRoughness: { metallicFactor: 0.7, roughnessFactor: 0.4 } }) - 1;
  gltf.meshes.push({ name: 'pipes', primitives: [{ attributes: { POSITION: first, NORMAL: first + 1 }, indices: first + 2, material }] });
  const parts = gltf.nodes.find((node: { name: string }) => node.name === 'parts');
  gltf.nodes.push({ name: 'pipes', mesh: gltf.meshes.length - 1, ...(parts?.translation && { translation: parts.translation }) });
  gltf.scenes[gltf.scene ?? 0].nodes.push(gltf.nodes.length - 1);
  gltf.buffers[0].byteLength = start + whole;
  return start + whole;
}
