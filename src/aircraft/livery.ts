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
export function paint(model: ArrayBuffer, pictures: [ArrayBuffer, ArrayBuffer], open = false): Uint8Array<ArrayBuffer> {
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
    material.emissiveFactor = [Math.max(kind, 0) * TRACE + TRACE / 2, 0, 0];
    if (index >= 0)
      material.pbrMetallicRoughness = { ...material.pbrMetallicRoughness, baseColorFactor: [1, 1, 1, 1], baseColorTexture: { index } };
  }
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
  return made;
}
