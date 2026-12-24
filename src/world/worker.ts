/// <reference lib="webworker" />
/** A background thread. pool.ts sends it work. */
import { jobs } from './jobs';
import { watchConnection } from './net';

declare const self: DedicatedWorkerGlobalScope;

watchConnection((working) => self.postMessage({ working }));

/** Pictures and arrays are handed over instead of copied. */
function owned(value: unknown, found: Transferable[] = []): Transferable[] {
  if (value instanceof ImageBitmap) found.push(value);
  else if (ArrayBuffer.isView(value)) found.push(value.buffer as ArrayBuffer);
  else if (value && typeof value === 'object')
    for (const part of Object.values(value)) if (part && typeof part === 'object') owned(part, found);
  return found;
}

self.onmessage = async ({ data: { id, name, order } }) => {
  try {
    const result = await (jobs[name as keyof typeof jobs] as (order: unknown) => Promise<unknown>)(order);
    self.postMessage({ id, result }, Array.isArray(result) ? [] : owned(result));
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
};
