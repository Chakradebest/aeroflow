/** Layers for Cesium's globe. Each hands out one square at a time. */
import {
  Credit,
  Event,
  GeographicTilingScheme,
  type ImageryProvider,
  type TilingScheme,
  WebMercatorTilingScheme,
} from '@cesium/engine';
import type { Tone } from '../ipc';
import { type MapOrder, toned } from './drawing';
import { work } from './pool';
import { AERIAL, OSM_CREDIT, SENTINEL } from './sources';

type Picture = ImageBitmap | OffscreenCanvas;

/** Cesium asks again later for whatever gets `undefined`. */
const MOST_AT_ONCE = 110;

const canvas = (width: number, height = width) => new OffscreenCanvas(width, height);
const paper = (from: OffscreenCanvas) => from.getContext('2d') as OffscreenCanvasRenderingContext2D;

abstract class Layer {
  readonly errorEvent = new Event();
  readonly tileDiscardPolicy = undefined;
  readonly proxy = undefined;
  readonly minimumLevel = undefined;
  readonly hasAlphaChannel: boolean = true;
  readonly tileWidth: number = 256;
  readonly tileHeight: number = 256;
  readonly rectangle: TilingScheme['rectangle'];
  private waiting = 0;
  /** Left out, or Cesium would name this source even where it shows nothing. */
  readonly credit = undefined;
  private readonly named = new Map<string, Credit[]>();

  protected constructor(
    readonly tilingScheme: TilingScheme,
    readonly maximumLevel: number,
    private readonly source_: Credit,
    rectangle?: TilingScheme['rectangle'],
  ) {
    this.rectangle = rectangle ?? tilingScheme.rectangle;
  }

  protected abstract make(x: number, y: number, z: number): Promise<Picture>;

  requestImage(x: number, y: number, level: number): Promise<Picture> | undefined {
    if (this.waiting >= MOST_AT_ONCE) return undefined;
    this.waiting++;
    return this.make(x, y, level)
      .then((picture) => {
        const names = this.getTileCredits(x, y, level);
        if (names.length === 0) names.push(this.source_);
        return picture;
      })
      .finally(() => {
        this.waiting--;
      });
  }

  /** Cesium asks this before the tile arrives, and reads the list later, with every frame. */
  getTileCredits(x: number, y: number, level: number): Credit[] {
    const key = `${level}/${x}/${y}`;
    const known = this.named.get(key);
    if (known) return known;
    const list: Credit[] = [];
    this.named.set(key, list);
    return list;
  }
  pickFeatures() {
    return undefined;
  }
  /** Cesium only looks at the properties above. */
  get provider() {
    return this as unknown as ImageryProvider;
  }
}

/** One of the pictures that come with AeroFlow. Works without a connection. */
export class PictureLayer extends Layer {
  override readonly hasAlphaChannel = false;
  private readonly picture: Promise<Picture>;

  constructor(picture: Promise<Picture>, width: number, credit: string, private readonly tone: Tone = 'natural') {
    // Two squares side by side at level 0.
    super(new GeographicTilingScheme(), Math.log2(width / 512), new Credit(credit, true));
    this.picture = picture;
  }

  protected async make(x: number, y: number, z: number) {
    const picture = await this.picture;
    const size = picture.height / 2 ** z;
    const made = canvas(256);
    paper(made).drawImage(picture, x * size, y * size, size, size, 0, 0, 256, 256);
    return toned(made, this.tone);
  }
}

/** The built-in Earth, cut into squares by tools/earth_tiles.py. It is there at once, with or without a connection. */
export class EarthLayer extends Layer {
  override readonly hasAlphaChannel = false;
  override readonly tileWidth = 512;
  override readonly tileHeight = 512;

  constructor(credit: string, private readonly tone: Tone = 'natural') {
    super(new GeographicTilingScheme(), 4, new Credit(credit, true));
  }

  protected async make(x: number, y: number, z: number) {
    return toned(await localPicture(`tiles/${z}/${x}/${y}.webp`), this.tone);
  }
}

export async function localPicture(name: string): Promise<ImageBitmap> {
  const answer = await fetch(`/earth/${name}`);
  if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
  return createImageBitmap(await answer.blob());
}

/** The Earth by night: dim land with the lamps on. */
export async function nightPicture(): Promise<OffscreenCanvas> {
  const [day, lamps] = await Promise.all([localPicture('day.webp'), localPicture('lights.webp')]);
  const made = canvas(4096, 2048);
  const pen = paper(made);
  pen.filter = 'saturate(0.35) brightness(0.34)';
  pen.drawImage(day, 0, 0, 4096, 2048);
  pen.filter = 'none';
  pen.globalCompositeOperation = 'multiply';
  pen.fillStyle = '#6f8fd0';
  pen.fillRect(0, 0, 4096, 2048);
  // The lamps are white on black: color them, then add them.
  const tint = canvas(4096, 2048);
  const tintPen = paper(tint);
  tintPen.drawImage(lamps, 0, 0, 4096, 2048);
  tintPen.globalCompositeOperation = 'multiply';
  tintPen.fillStyle = '#ffc070';
  tintPen.fillRect(0, 0, 4096, 2048);
  pen.globalCompositeOperation = 'lighter';
  pen.drawImage(tint, 0, 0);
  day.close();
  lamps.close();
  return made;
}

/** One layer for all photos, because the globe pays for every layer on every tile. */
export class PhotoLayer extends Layer {
  override readonly hasAlphaChannel = false;
  private readonly credits = new Map(
    [SENTINEL, ...AERIAL].map(({ id, credit }) => [id, new Credit(credit, true)]),
  );

  constructor(private readonly tone: Tone) {
    super(new WebMercatorTilingScheme(), 19, new Credit(SENTINEL.credit, true));
  }

  protected async make(x: number, y: number, z: number): Promise<Picture> {
    const names = this.getTileCredits(x, y, z);
    const { picture, source } = await work('photo', { x, y, z, tone: this.tone });
    const credit = this.credits.get(source);
    if (credit && names.length === 0) names.push(credit);
    return picture;
  }
}

export class MapLayer extends Layer {
  override readonly tileWidth = 512;
  override readonly tileHeight = 512;
  override readonly hasAlphaChannel: boolean;

  constructor(private readonly order: MapOrder) {
    super(new WebMercatorTilingScheme(), 18, new Credit(OSM_CREDIT, true));
    this.hasAlphaChannel = order.style === 'lines' || order.style === 'lamps';
  }

  protected make(x: number, y: number, z: number): Promise<Picture> {
    return work('map', { x, y, z, order: this.order });
  }
}
