/** Heights of the ground, from open elevation tiles in which color stands for height. */
import { getKept } from './kept';
import { Cache, toTile } from './tiles';

const SIZE = 256;
/** Finer tiles exist, but hold nothing new for most of the world. */
export const FINEST = 13;
/** Two names of the same server. A browser only asks each for six files at a time. */
const HOSTS = ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium', 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium'];

export type Heights = Float32Array;

/** Red, green and blue to meters. */
export const decode = (r: number, g: number, b: number) => r * 256 + g + b / 256 - 32768;

async function load(key: string): Promise<Heights> {
  const answer = await getKept(`${HOSTS[[...key].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 2]}/${key}.png`);
  if (!answer) throw new Error(`No elevation for ${key}`);
  // Color management would change heights.
  const picture = await createImageBitmap(await answer.blob(), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  const canvas = new OffscreenCanvas(SIZE, SIZE);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('No canvas for elevation');
  context.drawImage(picture, 0, 0);
  picture.close();
  const { data } = context.getImageData(0, 0, SIZE, SIZE);
  const heights = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < heights.length; i++)
    // The sea floor stays under water.
    heights[i] = Math.max(
      0,
      decode(data[i * 4] as number, data[i * 4 + 1] as number, data[i * 4 + 2] as number),
    );
  return heights;
}

/** Terrain squares up to this level are cut from a relief that is built in, so they never wait. */
const BUILT_IN = 8;
const RELIEF = 2048;
let relief: Promise<Heights> | undefined;
async function loadRelief(): Promise<Heights> {
  const answer = await fetch('/earth/relief.webp');
  if (!answer.ok) throw new Error('The built-in relief is missing');
  const picture = await createImageBitmap(await answer.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const context = new OffscreenCanvas(RELIEF, RELIEF).getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('No canvas for the relief');
  context.drawImage(picture, 0, 0);
  picture.close();
  const { data } = context.getImageData(0, 0, RELIEF, RELIEF);
  const heights = new Float32Array(RELIEF * RELIEF);
  for (let i = 0; i < heights.length; i++) heights[i] = ((data[i * 4] as number) * 256 + (data[i * 4 + 1] as number)) * 4;
  return heights;
}

const cache = new Cache<Heights>(160, load);
export const heightTile = (z: number, x: number, y: number) => cache.get(`${z}/${x}/${y}`);

/** Height at a point of a tile, from 0 to 1 in both directions, between the four nearest values. */
export function sample(heights: Heights, u: number, v: number, size = SIZE): number {
  const at = (n: number) => Math.max(0, Math.min(size - 1.001, n * size - 0.5));
  const [px, py] = [at(u), at(v)];
  const [x, y] = [Math.floor(px), Math.floor(py)];
  const [fx, fy] = [px - x, py - y];
  const near = (dx: number, dy: number) => heights[(y + dy) * size + x + dx] as number;
  return (
    (near(0, 0) * (1 - fx) + near(1, 0) * fx) * (1 - fy) +
    (near(0, 1) * (1 - fx) + near(1, 1) * fx) * fy
  );
}

/**
 * A square of heights for one terrain tile. It is cut from a coarser tile, which has enough
 * detail for the terrain and is shared by its neighbors.
 */
export async function heightsFor(z: number, x: number, y: number, side: number): Promise<Heights> {
  if (z <= BUILT_IN) {
    relief ??= loadRelief();
    const world = await relief;
    const made = new Float32Array(side * side);
    for (let row = 0; row < side; row++)
      for (let column = 0; column < side; column++)
        made[row * side + column] = sample(world, (x + column / (side - 1)) / 2 ** z, (y + row / (side - 1)) / 2 ** z, RELIEF);
    return made;
  }
  // One dot of the source for each point of the square: more would only be more to load.
  const source = Math.max(0, Math.min(FINEST, z - 3));
  const share = 2 ** (z - source);
  const [sx, sy] = [Math.floor(x / share), Math.floor(y / share)];
  const heights = await heightTile(source, sx, sy);
  const result = new Float32Array(side * side);
  for (let row = 0; row < side; row++)
    for (let column = 0; column < side; column++)
      result[row * side + column] = sample(
        heights,
        (x / share - sx) + column / (side - 1) / share,
        (y / share - sy) + row / (side - 1) / share,
      );
  return result;
}

/** 0 if the height can't be found, for example without a connection. */
export async function heightAt(lon: number, lat: number, z = FINEST): Promise<number> {
  const { x, y } = toTile(lon, lat, z);
  try {
    return sample(await heightTile(z, Math.floor(x), Math.floor(y)), x % 1, y % 1);
  } catch {
    return 0;
  }
}
