/**
 * Paint. A livery here is a color scheme that resembles the airline's: no logos, no names and no
 * artwork, because those are trademarks. Every scheme is approximate.
 */
export interface Livery {
  top: string;
  stripe: string;
  side: string;
  belly: string;
  /** Front and rest of the fin. */
  fin2: string;
  fin: string;
  engine: string;
  tip: string;
}

const WHITE = '#eceef0';
const scheme = (parts: Partial<Livery>): Livery => ({
  top: WHITE, stripe: WHITE, side: WHITE, belly: '#b9bec4', fin2: WHITE, fin: WHITE,
  engine: WHITE, tip: WHITE, ...parts,
});

export const LIVERIES: Record<string, Livery> = {
  KL: scheme({ top: '#2f9fd8', stripe: '#0c2f5c', belly: '#c9ced4', engine: '#c9d0d6', tip: '#2f9fd8' }),
  AF: scheme({ fin: '#17255c', fin2: '#c8202f', belly: '#dfe2e6', tip: '#17255c' }),
  DL: scheme({ belly: '#13294b', fin: '#13294b', fin2: '#b3152f', engine: '#13294b', tip: '#b3152f' }),
  AI: scheme({ stripe: '#7a1230', belly: '#6b1430', fin: '#b01e3a', fin2: '#c69a3f', engine: '#6b1430', tip: '#c69a3f' }),
  SQ: scheme({ stripe: '#c99b3b', side: WHITE, fin: '#14274e', fin2: '#c99b3b', tip: '#14274e' }),
  EK: scheme({ fin: '#b9242b', fin2: '#0f7a43', belly: '#d9dcdf', tip: '#b9242b' }),
  AA: scheme({ top: '#c3c9cf', stripe: '#c3c9cf', side: '#c3c9cf', belly: '#a9b0b7', fin: '#2456a6', fin2: '#b9253b', engine: '#c3c9cf', tip: '#c3c9cf' }),
  XC: scheme({ fin: '#c4122f', fin2: '#e8384f', engine: '#c4122f', belly: '#c4122f', tip: '#c4122f' }),
  CD: scheme({ fin: '#c4122f', fin2: '#e8384f', engine: '#c4122f', belly: '#c4122f', tip: '#c4122f' }),
  OR: scheme({ top: '#74bfe6', stripe: '#74bfe6', fin: '#74bfe6', fin2: '#d5202f', engine: '#74bfe6', tip: '#d5202f' }),
  BY: scheme({ top: '#74bfe6', stripe: '#74bfe6', fin: '#74bfe6', fin2: '#d5202f', engine: '#74bfe6', tip: '#d5202f' }),
  '6E': scheme({ belly: '#1d2f8f', fin: '#1d2f8f', fin2: '#3350b8', engine: '#1d2f8f', tip: '#1d2f8f' }),
  LH: scheme({ fin: '#0b1b48', fin2: '#0b1b48', belly: '#d4d8dc', tip: '#0b1b48' }),
  '': scheme({}),
};

export const liveryOf = (airline: string): Livery => LIVERIES[airline] ?? (LIVERIES[''] as Livery);

/** sRGB, as people write colors, to the linear values that a renderer calculates with. */
const linear = (hex: string): [number, number, number, number] => {
  const value = Number.parseInt(hex.slice(1), 16);
  const part = (shift: number) => {
    const c = ((value >> shift) & 255) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return [part(16), part(8), part(0), 1];
};

/** What surrounds someone in the cabin. */
const HULL = new Set(['top', 'stripe', 'side', 'belly', 'glass', 'seam']);

/**
 * Paints a model, by changing the colors in its description. The shape is left alone, except that `open`
 * leaves out the hull, for looking out of its windows. Wings, engines and tail stay.
 */
export function paint(model: ArrayBuffer, livery: Livery, open = false): Uint8Array<ArrayBuffer> {
  const view = new DataView(model);
  if (view.getUint32(0, true) !== 0x46546c67) throw new Error('Not a GLB model');
  const length = view.getUint32(12, true);
  const description = JSON.parse(new TextDecoder().decode(new Uint8Array(model, 20, length)));
  for (const material of description.materials ?? []) {
    const color = livery[material.name as keyof Livery];
    if (color) material.pbrMetallicRoughness = { ...material.pbrMetallicRoughness, baseColorFactor: linear(color) };
  }
  if (open)
    for (const mesh of description.meshes ?? [])
      mesh.primitives = mesh.primitives.filter(
        ({ material }: { material: number }) => !HULL.has(description.materials?.[material]?.name),
      );
  let text = JSON.stringify(description);
  // Parts of the file start at multiples of four.
  while (new TextEncoder().encode(text).length % 4) text += ' ';
  const words = new TextEncoder().encode(text);
  const rest = new Uint8Array(model, 20 + length);
  const made = new Uint8Array(20 + words.length + rest.length);
  const out = new DataView(made.buffer);
  out.setUint32(0, 0x46546c67, true);
  out.setUint32(4, 2, true);
  out.setUint32(8, made.length, true);
  out.setUint32(12, words.length, true);
  out.setUint32(16, 0x4e4f534a, true);
  made.set(words, 20);
  made.set(rest, 20 + words.length);
  return made;
}
