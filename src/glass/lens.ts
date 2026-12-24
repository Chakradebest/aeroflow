/**
 * The optics of a glass panel: flat in the middle, with a rounded edge that bends
 * what is behind it. Adapted from Sorty (MIT, same author).
 */

const REFRACTION = 1.5;
const SAMPLES = 128;

/**
 * How strongly light bends at each distance from the edge, from 0 to 1.
 * Snell's law for a surface shaped like a quarter of a squircle.
 */
export function edgeProfile(): number[] {
  const height = (t: number) => (1 - (1 - t) ** 4) ** 0.25;
  const bends = Array.from({ length: SAMPLES }, (_, i) => {
    const t = (i + 0.5) / SAMPLES;
    const slope = (height(Math.min(1, t + 0.001)) - height(Math.max(0, t - 0.001))) / 0.002;
    const incoming = Math.atan(slope);
    const inside = Math.asin(Math.sin(incoming) / REFRACTION);
    return height(t) * Math.tan(incoming - inside);
  });
  const strongest = Math.max(...bends);
  return bends.map((bend) => bend / strongest);
}

const PROFILE = edgeProfile();

export interface LensShape {
  width: number;
  height: number;
  radius: number;
  /** Width of the curved edge, in pixels. */
  edge: number;
  /** From 0 to 1: how much of the bending also reaches the flat middle. */
  splay?: number;
  /** Enlarges the middle. Needs `reach`, the pixels by which a full value moves a point. */
  zoom?: number;
  reach?: number;
}

/** One pixel per point: red moves it sideways, green up or down, 128 leaves it alone. */
export function lensMap({ width, height, radius, edge, splay = 0, zoom = 1, reach = 1 }: LensShape): Uint8ClampedArray<ArrayBuffer> {
  const pixels = new Uint8ClampedArray(width * height * 4);
  const corner = Math.min(radius, width / 2, height / 2);
  const inner = Math.min(width, height) / 2;
  // To enlarge, each point shows something nearer to the middle.
  const pull = (1 - 1 / zoom) / Math.max(reach, 1);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const fromX = x + 0.5 - width / 2;
      const fromY = y + 0.5 - height / 2;
      const cornerX = Math.abs(fromX) - (width / 2 - corner);
      const cornerY = Math.abs(fromY) - (height / 2 - corner);
      const outX = Math.max(cornerX, 0);
      const outY = Math.max(cornerY, 0);
      const length = Math.hypot(outX, outY);
      const depth = corner - length - Math.min(Math.max(cornerX, cornerY), 0);
      let bend = depth > 0 && depth < edge ? (PROFILE[Math.floor((depth / edge) * SAMPLES)] ?? 0) : 0;
      // Weaker toward the middle, and nothing where opposite sides meet.
      if (splay > 0 && depth > 0 && depth < inner) bend = Math.max(bend, splay * 0.55 * (1 - depth / inner) ** 1.5);
      const flat = length === 0;
      const normalX = flat ? Number(cornerX > cornerY) : outX / length;
      const normalY = flat ? Number(cornerX <= cornerY) : outY / length;
      const index = (y * width + x) * 4;
      pixels[index] = 128 - (Math.sign(fromX) * normalX * bend + fromX * pull) * 127;
      pixels[index + 1] = 128 - (Math.sign(fromY) * normalY * bend + fromY * pull) * 127;
      pixels[index + 2] = 128;
      pixels[index + 3] = 255;
    }
  }
  return pixels;
}
