/** Spreads the work over a few background threads. */
import type { Jobs } from './jobs';

type Order<Name extends keyof Jobs> = Parameters<Jobs[Name]>[0];
type Result<Name extends keyof Jobs> = Awaited<ReturnType<Jobs[Name]>>;

/** More would only wait for the same connection, and warm the computer. */
const THREADS = Math.max(2, Math.min(6, Math.floor((navigator.hardwareConcurrency || 4) / 3)));

const workers: Worker[] = [];
const waiting = new Map<number, { done: (result: never) => void; failed: (error: Error) => void }>();
const connected: boolean[] = [];
const watchers = new Set<(working: boolean) => void>();
let next = 0;

function workerFor(place: number): Worker {
  const index = Math.abs(place) % THREADS;
  const known = workers[index];
  if (known) return known;
  const made = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  connected[index] = true;
  made.onmessage = ({ data }) => {
    if ('working' in data) {
      connected[index] = data.working;
      const working = connected.some(Boolean);
      for (const watcher of watchers) watcher(working);
      return;
    }
    const { id, result, error } = data;
    const job = waiting.get(id);
    waiting.delete(id);
    if (error) job?.failed(new Error(error));
    else job?.done(result as never);
  };
  workers[index] = made;
  return made;
}

/**
 * Has something done in the background. The same area always goes to the same thread, which
 * has its photos, heights and shapes at hand.
 */
export function work<Name extends keyof Jobs>(name: Name, order: Order<Name>): Promise<Result<Name>> {
  const { x = 0, y = 0, z = 0 } = order as { x?: number; y?: number; z?: number };
  const coarse = 2 ** Math.max(0, z - 12);
  const worker = workerFor(Math.floor(x / coarse) + 3 * Math.floor(y / coarse));
  const id = ++next;
  return new Promise<Result<Name>>((done, failed) => {
    waiting.set(id, { done: done as (result: never) => void, failed });
    worker.postMessage({ id, name, order });
  });
}

/** Told when the map services stop answering, and when they answer again. */
export function watchConnection(watcher: (working: boolean) => void): () => void {
  watchers.add(watcher);
  watcher(connected.length === 0 || connected.some(Boolean));
  return () => watchers.delete(watcher);
}
