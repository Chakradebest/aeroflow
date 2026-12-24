/**
 * Makes the pictures that lie on the globe: photos, maps and relief. No Cesium in here, because
 * this runs on background threads (worker.ts), so the picture on screen never waits for it.
 */
import type { Tone } from '../ipc';
import { heightTile, sample } from './elevation';
import { get } from './net';
import { AERIAL_FROM, aerialAt, SENTINEL } from './sources';
import { Cache, fromTile } from './tiles';
import { FINEST, vectorTile } from './vector';

type Picture = ImageBitmap | OffscreenCanvas;

const canvas = (width: number, height = width) => new OffscreenCanvas(width, height);
const paper = (from: OffscreenCanvas) => from.getContext('2d') as OffscreenCanvasRenderingContext2D;

/** Lays one hue over a picture and keeps its light and shadow. */
const TONES: Partial<Record<Tone, { hue: string; shade: string; light: string }>> = {
  mono: { hue: '#808080', shade: '#ffffff', light: 'brightness(1.42) contrast(0.86)' },
  midnight: { hue: '#5272a8', shade: '#aebfe2', light: 'brightness(1.16) contrast(0.86)' },
  vintage: { hue: '#a08a68', shade: '#fdf3e2', light: 'brightness(1.5) contrast(0.82)' },
};
export function toned(picture: Picture, tone: Tone): Picture {
  const look = TONES[tone];
  if (!look) return picture;
  const made = canvas(picture.width, picture.height);
  const pen = paper(made);
  pen.filter = look.light;
  pen.drawImage(picture, 0, 0);
  pen.filter = 'none';
  pen.globalCompositeOperation = 'color';
  pen.fillStyle = look.hue;
  pen.fillRect(0, 0, made.width, made.height);
  pen.globalCompositeOperation = 'multiply';
  pen.fillStyle = look.shade;
  pen.fillRect(0, 0, made.width, made.height);
  return made;
}

/** Graphics cards read pictures from the bottom up. */
const finished = (picture: Picture) => createImageBitmap(picture, { imageOrientation: 'flipY' });

const aerialTiles = new Cache<Picture | undefined>(260, async (key) => {
  const [z, x, y] = key.split('/').map(Number) as [number, number, number];
  const { lon, lat } = fromTile(x + 0.5, y + 0.5, z);
  const source = aerialAt(lon, lat);
  if (!source || z < AERIAL_FROM || z > source.finest) return undefined;
  const answer = await get(source.url(z, x, y));
  // A page with an error message is no picture either.
  if (!answer?.headers.get('content-type')?.startsWith('image/')) return undefined;
  return withoutWhite(await answer.blob());
});

/** Aerial photos of one tile, upright. `undefined` where there are none. Shared: don't close it. */
export const aerialTile = (x: number, y: number, z: number) => aerialTiles.get(`${z}/${x}/${y}`);

/** The finest photo that covers a tile, which may be of a larger area. */
async function bestAerial(x: number, y: number, z: number) {
  const { lon, lat } = fromTile(x + 0.5, y + 0.5, z);
  const source = aerialAt(lon, lat);
  if (!source) return undefined;
  const from = Math.min(z, source.finest);
  for (let level = from; level >= Math.max(AERIAL_FROM, from - 2); level--) {
    const share = 2 ** (z - level);
    const picture = await aerialTile(Math.floor(x / share), Math.floor(y / share), level).catch(() => undefined);
    if (picture) return { picture, share, source };
  }
  return undefined;
}

const spaceTiles = new Cache<ImageBitmap | undefined>(320, async (key) => {
  const [z, x, y] = key.split('/').map(Number) as [number, number, number];
  const answer = await get(SENTINEL.url(z, x, y));
  return answer && createImageBitmap(await answer.blob());
});

/**
 * Photos of the whole Earth: from aircraft where a country publishes them, from space
 * elsewhere. `source` says whose photo it is.
 */
export async function photo(x: number, y: number, z: number, tone: Tone): Promise<{ picture: ImageBitmap; source: string }> {
  const found = await bestAerial(x, y, z);
  if (found && found.share === 1 && !(found.picture instanceof OffscreenCanvas))
    return { picture: await finished(toned(found.picture, tone)), source: found.source.id };
  const made = canvas(256);
  const pen = paper(made);
  pen.imageSmoothingQuality = 'high';
  const lay = (picture: Picture, share: number) => {
    const size = picture.width / share;
    pen.drawImage(picture, (x % share) * size, (y % share) * size, size, size, 0, 0, 256, 256);
  };
  // A canvas is a photo with holes, so something has to show through them.
  if (!found || found.picture instanceof OffscreenCanvas) {
    const level = Math.min(z, SENTINEL.finest);
    const share = 2 ** (z - level);
    const below = await spaceTiles.get(`${level}/${Math.floor(x / share)}/${Math.floor(y / share)}`);
    if (below) {
      // Pictures from space are darker than the photos.
      pen.filter = 'saturate(0.92) brightness(1.16)';
      lay(below, share);
      pen.filter = 'none';
    }
  }
  if (found) lay(found.picture, found.share);
  return { picture: await finished(toned(made, tone)), source: found?.source.id ?? SENTINEL.id };
}

/** Loads what a square will need, before it is seen. */
export async function warm(x: number, y: number, z: number): Promise<void> {
  if (z >= AERIAL_FROM && (await bestAerial(x, y, z))) return;
  const level = Math.min(z, SENTINEL.finest);
  const share = 2 ** (z - level);
  await spaceTiles.get(`${level}/${Math.floor(x / share)}/${Math.floor(y / share)}`);
}

/** Aerial photos of a whole square of buildings, for the roofs. `undefined` if any is missing. */
export async function roofs(x: number, y: number, z: number, level: number, tone: Tone): Promise<ImageBitmap | undefined> {
  const share = 2 ** (level - z);
  const made = canvas(share * 256);
  const pen = paper(made);
  const found = await Promise.all(
    Array.from({ length: share * share }, async (_, i) => {
      const [column, row] = [i % share, Math.floor(i / share)];
      const picture = await aerialTile(x * share + column, y * share + row, level).catch(() => undefined);
      if (picture) pen.drawImage(picture, column * 256, row * 256, 256, 256);
      return picture !== undefined;
    }),
  );
  return found.every(Boolean) ? finished(toned(made, tone)) : undefined;
}

/**
 * Sources paint what lies outside their country pure white. A canvas if part of the picture
 * was, `undefined` if all of it was, and otherwise the picture as it is.
 */
async function withoutWhite(blob: Blob): Promise<Picture | undefined> {
  const picture = await createImageBitmap(blob);
  // Looking at nine points is enough to know whether a closer look is needed.
  const probe = canvas(3);
  const probePen = probe.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
  probePen.imageSmoothingEnabled = false;
  probePen.drawImage(picture, 0, 0, 3, 3);
  const few = probePen.getImageData(0, 0, 3, 3).data;
  const white = (data: Uint8ClampedArray, i: number) =>
    (data[i] as number) + (data[i + 1] as number) + (data[i + 2] as number) >= 762;
  const points = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => [...few.slice(n * 4, n * 4 + 3)] as [number, number, number]);
  // Open sea has another blue in every source. Taken from one, it has no edges.
  const spread = [0, 1, 2].map((c) => Math.max(...points.map((p) => p[c] as number)) - Math.min(...points.map((p) => p[c] as number)));
  if (Math.max(...spread) < 16 && points.every(([r, , b]) => b > r + 6)) {
    picture.close();
    return undefined;
  }
  if (![0, 1, 2, 3, 4, 5, 6, 7, 8].some((n) => white(few, n * 4))) return picture;

  const made = canvas(picture.width, picture.height);
  const pen = made.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
  pen.drawImage(picture, 0, 0);
  const pixels = pen.getImageData(0, 0, made.width, made.height);
  const { data } = pixels;
  let count = 0;
  for (let i = 0; i < data.length; i += 4)
    if (white(data, i)) {
      data[i + 3] = 0;
      count++;
    }
  const share = count / (data.length / 4);
  // A few white pixels are roofs or snow.
  if (share < 0.1) return picture;
  picture.close();
  if (share > 0.995) return undefined;
  pen.putImageData(pixels, 0, 0);
  return made;
}

/** Colors of the theme that maps may use. */
export interface MapTheme {
  canvas: string;
  tint: string;
  text: string;
  accent: string;
  light: boolean;
}

export type MapStyle = 'map' | 'minimal' | 'terrain' | 'lines';

/** What may be drawn over photos. */
export interface Lines {
  roads: boolean;
  borders: boolean;
}

interface Colors {
  land: string;
  water: string;
  green: string;
  town: string;
  building: string;
  road: string;
  main: string;
  edge: string;
  border: string;
}

const MAP: Colors = {
  land: '#f2efe8', water: '#a9cfe6', green: '#d3e5c5', town: '#e9e5dc', building: '#ddd6ca',
  road: '#ffffff', main: '#ffe2a0', edge: '#d2cabc', border: '#a08bb0',
};
const RELIEF: Colors = {
  ...MAP, water: '#8fbcd8', green: 'transparent', town: 'transparent', building: 'transparent',
  road: 'rgb(255 255 255 / 0.55)', main: 'rgb(255 255 255 / 0.85)', edge: 'rgb(90 80 60 / 0.25)',
};
/** Over photos: only what helps to find the way. */
const LINES: Colors = {
  ...MAP, land: 'transparent', water: 'transparent', green: 'transparent', town: 'transparent',
  building: 'transparent', road: 'rgb(255 255 255 / 0.28)', main: 'rgb(255 236 190 / 0.55)',
  edge: 'transparent', border: 'rgb(255 255 255 / 0.75)',
};

function colorsOf(style: MapStyle, theme: MapTheme): Colors {
  const mix = (share: number, over = theme.text) => `color-mix(in srgb, ${over} ${share}%, ${theme.tint})`;
  if (style === 'map') return MAP;
  if (style === 'terrain') return RELIEF;
  if (style === 'lines') return LINES;
  return {
    land: mix(theme.light ? 6 : 12), water: theme.canvas, green: 'transparent',
    town: mix(theme.light ? 10 : 16), building: mix(20), road: mix(theme.light ? 22 : 30),
    main: mix(70, theme.accent), edge: 'transparent', border: mix(45),
  };
}

export interface MapOrder {
  style: MapStyle;
  theme: MapTheme;
  lines: Lines;
}

/** A map drawn here, from shapes. That way it can take the colors of the theme. */
export async function map(x: number, y: number, level: number, { style, theme, lines }: MapOrder): Promise<ImageBitmap> {
    const z = Math.min(level, FINEST);
    const share = 2 ** (level - z);
    const [tx, ty] = [Math.floor(x / share), Math.floor(y / share)];
    const size = 512;
    const made = canvas(size);
    const pen = paper(made);
    const colors = colorsOf(style, theme);
    if (style === 'terrain') await relief(pen, x, y, level, size);
    else if (style !== 'lines') {
      pen.fillStyle = colors.land;
      pen.fillRect(0, 0, size, size);
    }
    const tile = await vectorTile(z, tx, ty);
    if (!tile) return finished(made);

    const trace = (name: string, wanted?: (properties: Record<string, unknown>) => boolean) => {
      const layer = tile.layers[name];
      const path = new Path2D();
      if (!layer) return path;
      const scale = (size * share) / layer.extent;
      const [ox, oy] = [(x - tx * share) * size, (y - ty * share) * size];
      for (let i = 0; i < layer.length; i++) {
        const feature = layer.feature(i);
        if (feature.type === 1 || (wanted && !wanted(feature.properties))) continue;
        for (const line of feature.loadGeometry()) {
          line.forEach((point, n) => {
            const [px, py] = [point.x * scale - ox, point.y * scale - oy];
            if (n === 0) path.moveTo(px, py);
            else path.lineTo(px, py);
          });
          if (feature.type === 3) path.closePath();
        }
      }
      return path;
    };
    // Tracing is what takes time, so nothing is traced that wouldn't be seen.
    const fill = (color: string, ...what: Parameters<typeof trace>) => {
      if (color === 'transparent') return;
      pen.fillStyle = color;
      pen.fill(trace(...what), 'evenodd');
    };
    const stroke = (path: Path2D, color: string, width: number, dash: number[] = []) => {
      if (color === 'transparent') return;
      pen.strokeStyle = color;
      pen.lineWidth = width;
      pen.setLineDash(dash);
      pen.stroke(path);
    };
    pen.lineJoin = 'round';
    pen.lineCap = 'round';

    const kind = (...wanted: string[]) => (p: Record<string, unknown>) => wanted.includes(String(p.class));
    fill(colors.town, 'landuse', kind('residential', 'commercial', 'industrial', 'suburb'));
    fill(colors.green, 'landcover', kind('wood', 'grass', 'forest', 'park'));
    fill(colors.green, 'park');
    fill(colors.water, 'water');
    if (z > 7) stroke(trace('waterway'), colors.water, level > 12 ? 3 : 1.2);
    fill(colors.edge, 'aeroway');
    if (level > 14) fill(colors.building, 'building');

    // Twice as wide with every level from 13 on, as roads are.
    const grow = Math.max(1, 2 ** (level - 15));
    if (lines.roads) {
    const small = z >= 12 ? trace('transportation', kind('minor', 'service', 'tertiary')) : undefined;
    const large = trace('transportation', kind('secondary', 'primary'));
    const huge = trace('transportation', kind('motorway', 'trunk'));
    if (small) stroke(small, colors.road, 2.4 * grow);
    if (z >= 8) {
      stroke(large, colors.edge, 5 * grow);
      stroke(large, colors.road, 3.6 * grow);
    }
    if (z >= 5) {
      stroke(huge, colors.edge, (z > 8 ? 7 : 2.4) * grow);
      stroke(huge, colors.main, (z > 8 ? 5 : 1.6) * grow);
    }
    stroke(trace('transportation', kind('rail')), colors.edge, 1.5 * grow);
    }
    if (!lines.borders) return finished(made);
    const land = (p: Record<string, unknown>) => p.admin_level === 2 && !p.maritime;
    stroke(trace('boundary', land), colors.border, 2);
    const region = (p: Record<string, unknown>) => p.admin_level === 4 && !p.maritime;
    if (z > 3) stroke(trace('boundary', region), colors.border, 1, [4, 5]);
    return finished(made);
}

/** Colors by height, in meters. */
const STEPS: [number, [number, number, number]][] = [
  [0, [172, 203, 160]], [150, [196, 216, 170]], [500, [228, 222, 178]], [1200, [214, 188, 142]],
  [2200, [180, 148, 118]], [3200, [172, 160, 154]], [4200, [240, 240, 242]], [9000, [255, 255, 255]],
];

export function heightColor(height: number): [number, number, number] {
  for (let i = 1; i < STEPS.length; i++) {
    const [low, a] = STEPS[i - 1] as (typeof STEPS)[number];
    const [high, b] = STEPS[i] as (typeof STEPS)[number];
    if (height <= high) {
      const t = Math.max(0, (height - low) / (high - low));
      return [0, 1, 2].map((n) => (a[n] as number) + ((b[n] as number) - (a[n] as number)) * t) as [number, number, number];
    }
  }
  return [255, 255, 255];
}

/** Colored heights, with shadows as if lit from the northwest. */
async function relief(
  pen: OffscreenCanvasRenderingContext2D,
  x: number,
  y: number,
  level: number,
  size: number,
) {
  const z = Math.min(13, level);
  const share = 2 ** (level - z);
  const [tx, ty] = [Math.floor(x / share), Math.floor(y / share)];
  const heights = await heightTile(z, tx, ty);
  const side = 256;
  const picture = new ImageData(side, side);
  const { lat } = fromTile(x + 0.5, y + 0.5, level);
  const pixel = (40_075_017 * Math.cos((lat * Math.PI) / 180)) / 2 ** level / side;
  // From far away real slopes hardly show.
  const steep = Math.max(1, 2 ** ((9 - level) * 0.65)) * 1.6;
  const at = (column: number, row: number) =>
    sample(heights, (x / share - tx) + (column + 0.5) / side / share, (y / share - ty) + (row + 0.5) / side / share);
  for (let row = 0; row < side; row++)
    for (let column = 0; column < side; column++) {
      const height = at(column, row);
      const east = ((at(column + 1, row) - at(column - 1, row)) / (2 * pixel)) * steep;
      const south = ((at(column, row + 1) - at(column, row - 1)) / (2 * pixel)) * steep;
      const light = (0.55 * east + 0.55 * south + 0.63) / Math.hypot(east, south, 1);
      const shade = 0.5 + 0.8 * Math.max(0, light);
      const color = heightColor(height);
      const i = (row * side + column) * 4;
      for (let n = 0; n < 3; n++) picture.data[i + n] = (color[n] as number) * shade;
      picture.data[i + 3] = 255;
    }
  const small = canvas(side);
  paper(small).putImageData(picture, 0, 0);
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(small, 0, 0, size, size);
}
