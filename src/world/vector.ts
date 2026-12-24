/** Map data as shapes: outlines of water, roads and buildings, and names of places. */
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { get } from './net';
import { Cache } from './tiles';

export const FINEST = 14;

let template: Promise<string> | undefined;

/** The address changes with every release of the map, so it has to be asked for. */
function address(): Promise<string> {
  template ??= (async () => {
    const answer = await get('https://tiles.openfreemap.org/planet');
    const { tiles } = (await answer?.json()) as { tiles: string[] };
    return tiles[0] as string;
  })();
  template.catch(() => {
    template = undefined;
  });
  return template;
}

const cache = new Cache<VectorTile | undefined>(120, async (key) => {
  const [z, x, y] = key.split('/') as [string, string, string];
  const url = (await address()).replace('{z}', z).replace('{x}', x).replace('{y}', y);
  const answer = await get(url);
  return answer && new VectorTile(new PbfReader(new Uint8Array(await answer.arrayBuffer())));
});

export const vectorTile = (z: number, x: number, y: number) => cache.get(`${z}/${x}/${y}`);
