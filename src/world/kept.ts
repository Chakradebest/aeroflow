/**
 * Files from the internet that never change, kept on disk within limits. For servers that don't tell a browser
 * how long it may keep them. All others are kept by the browser itself, for as long as their servers allow.
 */
import { get } from './net';

const NAME = 'aeroflow-heights-1';
/** At about 100 kB each this is at most 150 MB. */
const MOST = 1500;
let store: Promise<Cache | undefined> | undefined;
const opened = () => {
  store ??= typeof caches === 'undefined' ? Promise.resolve(undefined) : caches.open(NAME).catch(() => undefined);
  return store;
};
let added = 0;

async function tidy(from: Cache) {
  const keys = await from.keys();
  // The oldest come first.
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MOST)).map((key) => from.delete(key)));
}

export async function getKept(url: string): Promise<Response | undefined> {
  const from = await opened();
  const known = await from?.match(url).catch(() => undefined);
  if (known) return known;
  const answer = await get(url);
  if (answer && from) {
    // A full disk must not stop the map.
    void from.put(url, answer.clone()).catch(() => undefined);
    if (++added % 100 === 1) void tidy(from).catch(() => undefined);
  }
  return answer;
}
