/** Arithmetic for map tiles in Web Mercator: which square of the world is where. */
const RAD = Math.PI / 180;

export interface Tile {
  z: number;
  x: number;
  y: number;
}

/** Position in tiles from the top left corner of the world, with decimals. */
export function toTile(lon: number, lat: number, z: number): { x: number; y: number } {
  const count = 2 ** z;
  const bounded = Math.max(-85.0511, Math.min(85.0511, lat));
  return {
    x: ((lon + 180) / 360) * count,
    y: ((1 - Math.asinh(Math.tan(bounded * RAD)) / Math.PI) / 2) * count,
  };
}

export function fromTile(x: number, y: number, z: number): { lon: number; lat: number } {
  const count = 2 ** z;
  return {
    lon: (x / count) * 360 - 180,
    lat: Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / count))) / RAD,
  };
}

/** Tiles around a place, nearest first. */
export function around(lon: number, lat: number, z: number, radius: number): Tile[] {
  const middle = toTile(lon, lat, z);
  const count = 2 ** z;
  const found: (Tile & { away: number })[] = [];
  const reach = Math.ceil(radius);
  for (let dy = -reach; dy <= reach; dy++)
    for (let dx = -reach; dx <= reach; dx++) {
      const [x, y] = [Math.floor(middle.x) + dx, Math.floor(middle.y) + dy];
      const away = Math.hypot(x + 0.5 - middle.x, y + 0.5 - middle.y);
      if (y >= 0 && y < count && away <= radius + 0.5)
        found.push({ z, x: ((x % count) + count) % count, y, away });
    }
  return found.sort((a, b) => a.away - b.away).map(({ z, x, y }) => ({ z, x, y }));
}

export const keyOf = ({ z, x, y }: Tile) => `${z}/${x}/${y}`;

/** Whether a place is inside an outline of [lon, lat] corners. */
export function inside(outline: readonly (readonly [number, number])[], lon: number, lat: number) {
  let within = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, ay] = outline[i] as [number, number];
    const [bx, by] = outline[j] as [number, number];
    if (ay > lat !== by > lat && lon < ((bx - ax) * (lat - ay)) / (by - ay) + ax) within = !within;
  }
  return within;
}

/** Keeps the results that were used last, and shares requests that are still under way. */
export class Cache<T> {
  private readonly kept = new Map<string, Promise<T>>();
  constructor(
    private readonly most: number,
    private readonly load: (key: string) => Promise<T>,
  ) {}

  get(key: string): Promise<T> {
    const known = this.kept.get(key);
    if (known) {
      this.kept.delete(key);
      this.kept.set(key, known);
      return known;
    }
    const loading = this.load(key);
    this.kept.set(key, loading);
    // A failed request may succeed the next time.
    loading.catch(() => this.kept.delete(key));
    if (this.kept.size > this.most) this.kept.delete(this.kept.keys().next().value as string);
    return loading;
  }
}

/** On the ellipsoid that maps are measured on. */
export function metersPerDegree(lat: number): { east: number; north: number } {
  const phi = (lat * Math.PI) / 180;
  const [a, e2] = [6_378_137, 0.00669437999014];
  const w = Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
  const degree = Math.PI / 180;
  return { east: (a / w) * Math.cos(phi) * degree, north: ((a * (1 - e2)) / w ** 3) * degree };
}

