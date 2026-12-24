/** What the background threads can do. Everything here runs in worker.ts. */
import { classifyRings } from '@mapbox/vector-tile';
import { type Building, type Mesh, meshOf } from './building-mesh';
import { map, type MapOrder, photo, roofs, warm } from './drawing';
import type { Tone } from '../ipc';
import { soon } from './net';
import { heightAt, heightsFor, heightTile, sample } from './elevation';
import type { Strip } from '../flight/path';
import { around, fromTile, inside, metersPerDegree, type Tile } from './tiles';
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

/** Puts pieces of runways together that lie on one line. Parallel runways are at least 200 m apart. */
export function joined(pieces: Strip[]): Strip[] {
  const lat = pieces[0]?.[0].lat ?? 0;
  const { east, north } = metersPerDegree(lat);
  const flat = (p: { lon: number; lat: number }) => [p.lon * east, p.lat * north] as const;
  const long = ([a, b]: Strip) => Math.hypot(flat(a)[0] - flat(b)[0], flat(a)[1] - flat(b)[1]);
  const found: Strip[] = [];
  for (const piece of pieces.toSorted((a, b) => long(b) - long(a))) {
    const own = found.findIndex(([a, b]) => {
      const [ax, ay] = flat(a);
      const [bx, by] = flat(b);
      const l = Math.hypot(bx - ax, by - ay) || 1;
      const [ux, uy] = [(bx - ax) / l, (by - ay) / l];
      return piece.every((p) => {
        const [x, y] = flat(p);
        const [along, beside] = [(x - ax) * ux + (y - ay) * uy, (x - ax) * uy - (y - ay) * ux];
        return Math.abs(beside) < 60 && along > -4000 && along < l + 4000;
      });
    });
    const line = found[own];
    if (!line) {
      if (long(piece) > 250) found.push(piece);
      continue;
    }
    // The two points that are furthest apart.
    const all = [...line, ...piece];
    let best = line;
    for (const a of all) for (const b of all) if (long([a, b]) > long(best)) best = [a, b];
    found[own] = best;
  }
  return found;
}

export const jobs = {
  photo: ({ x, y, z, tone }: Tile & { tone: Tone }) => photo(x, y, z, tone),
  warm: async ({ x, y, z, soon: now }: Tile & { soon: boolean }): Promise<undefined> => {
    const both = () => Promise.allSettled([warm(x, y, z), heightsFor(z, x, y, 2)]);
    await (now ? both() : soon(both));
    return undefined;
  },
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
    // The cabins of control towers are mapped without what they stand on. Nothing floats, so they get a foot.
    for (const one of buildings) {
      if (one.from < 6) continue;
      const [px, py] = (one.rings[0] ?? []).reduce(([sx, sy], [ox, oy], _, all) => [sx + ox / all.length, sy + oy / all.length], [0, 0]);
      const held = buildings.some((other) => other !== one && other.from < one.from && other.to >= one.from - 2 && inside(other.rings[0] ?? [], px, py));
      if (!held) one.from = 0;
    }
    const [first, last] = [fromTile(x, y, z), fromTile(x + 1, y + 1, z)];
    const mesh = meshOf(buildings, [(last.lon - first.lon) * east, (first.lat - last.lat) * north]);
    return mesh.indices.length > 0 ? mesh : undefined;
  },

  /** The runways of an airport, as lines from one end to the other. */
  async runways({ lon, lat }: { lon: number; lat: number }): Promise<Strip[]> {
    const pieces: Strip[] = [];
    await Promise.all(
      around(lon, lat, 12, 1).map(async (tile) => {
        const layer = (await vectorTile(tile.z, tile.x, tile.y).catch(() => undefined))?.layers.aeroway;
        for (let i = 0; layer && i < layer.length; i++) {
          const feature = layer.feature(i);
          if (feature.type !== 2 || feature.properties.class !== 'runway') continue;
          for (const line of feature.loadGeometry()) {
            const points = line.map((p) => fromTile(tile.x + p.x / layer.extent, tile.y + p.y / layer.extent, tile.z));
            const [a, b] = [points[0], points.at(-1)];
            if (a && b) pieces.push([a, b]);
          }
        }
      }),
    );
    return joined(pieces);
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
