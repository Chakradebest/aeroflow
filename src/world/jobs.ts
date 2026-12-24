/** What the background threads can do. Everything here runs in worker.ts. */
import { classifyRings } from '@mapbox/vector-tile';
import { type Building, type Mesh, meshOf } from './building-mesh';
import { map, type MapOrder, photo, roofs } from './drawing';
import type { Tone } from '../ipc';
import { heightAt, heightsFor, heightTile, sample } from './elevation';
import { fromTile, metersPerDegree, type Tile } from './tiles';
import { vectorTile } from './vector';

/** Without a height in the map data: about two floors. */
const USUAL = 6;

export interface Place {
  kind: string;
  name: string;
  rank: number;
  lon: number;
  lat: number;
}

export const jobs = {
  photo: ({ x, y, z, tone }: Tile & { tone: Tone }) => photo(x, y, z, tone),
  map: ({ x, y, z, order }: Tile & { order: MapOrder }) => map(x, y, z, order),
  roofs: ({ x, y, z, level, tone }: Tile & { level: number; tone: Tone }) => roofs(x, y, z, level, tone),
  heights: ({ x, y, z, side }: Tile & { side: number }) =>
    // Without heights the ground is flat, which is better than a hole.
    heightsFor(z, x, y, side).catch(() => new Float32Array(side * side)),
  heightAt: ({ lon, lat, z }: { lon: number; lat: number; z: number }) => heightAt(lon, lat, z),

  async buildings({ x, y, z }: Tile): Promise<Mesh | undefined> {
    const layer = (await vectorTile(z, x, y))?.layers.building;
    if (!layer) return undefined;
    const heights = await heightTile(13, Math.floor(x / 2), Math.floor(y / 2)).catch(() => undefined);
    const middle = fromTile(x + 0.5, y + 0.5, z);
    const { east, north } = metersPerDegree(middle.lat);
    const buildings: Building[] = [];
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i);
      const { render_height, render_min_height, hide_3d } = feature.properties;
      if (feature.type !== 3 || hide_3d) continue;
      for (const polygon of classifyRings(feature.loadGeometry())) {
        const [outline] = polygon;
        if (!outline?.length) continue;
        const cx = outline.reduce((sum, p) => sum + p.x, 0) / outline.length / layer.extent;
        const cy = outline.reduce((sum, p) => sum + p.y, 0) / outline.length / layer.extent;
        // Tiles overlap a little. Each building belongs to the one that holds its middle.
        if (cx < 0 || cx >= 1 || cy < 0 || cy >= 1) continue;
        const from = Number(render_min_height) || 0;
        buildings.push({
          from,
          to: Math.max(Number(render_height) || USUAL, from + 1),
          ground: heights ? sample(heights, ((x % 2) + cx) / 2, ((y % 2) + cy) / 2) : 0,
          rings: polygon.map((ring) =>
            ring.map((p): [number, number] => {
              const { lon, lat } = fromTile(x + p.x / layer.extent, y + p.y / layer.extent, z);
              return [(lon - middle.lon) * east, (lat - middle.lat) * north];
            }),
          ),
        });
      }
    }
    const [first, last] = [fromTile(x, y, z), fromTile(x + 1, y + 1, z)];
    const mesh = meshOf(buildings, [(last.lon - first.lon) * east, (first.lat - last.lat) * north]);
    return mesh.indices.length > 0 ? mesh : undefined;
  },

  async places({ x, y, z }: Tile): Promise<Place[]> {
    const layer = (await vectorTile(z, x, y).catch(() => undefined))?.layers.place;
    const found: Place[] = [];
    for (let i = 0; layer && i < layer.length; i++) {
      const feature = layer.feature(i);
      const { class: kind, name, 'name:en': english, rank } = feature.properties;
      const point = feature.loadGeometry()[0]?.[0];
      if (!point) continue;
      found.push({
        ...fromTile(x + point.x / layer.extent, y + point.y / layer.extent, z),
        kind: String(kind),
        name: String(english ?? name ?? ''),
        rank: Number(rank ?? 50),
      });
    }
    return found;
  },
};

export type Jobs = typeof jobs;
