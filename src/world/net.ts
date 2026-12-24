/** Fetching for the world, with one place that knows whether it works. */
type Watcher = (working: boolean) => void;

let failures = 0;
let working = true;
const watchers = new Set<Watcher>();

/** Told when several requests in a row fail, and again when one succeeds. */
export function watchConnection(watcher: Watcher): () => void {
  watchers.add(watcher);
  watcher(working);
  return () => watchers.delete(watcher);
}

function note(succeeded: boolean) {
  failures = succeeded ? 0 : failures + 1;
  const now = failures < 6;
  if (now === working) return;
  working = now;
  for (const watcher of watchers) watcher(working);
}

let later = false;
/** Whatever `work` asks for at once may wait for what is on screen. */
export function soon<T>(work: () => T): T {
  later = true;
  try {
    return work();
  } finally {
    later = false;
  }
}

/** `undefined` where a source simply has nothing. */
export async function get(url: string): Promise<Response | undefined> {
  const priority = later ? 'low' : 'high';
  let answer: Response;
  try {
    answer = await fetch(url, { priority });
  } catch (error) {
    note(false);
    throw error;
  }
  // A missing tile is an answer too.
  note(answer.status < 500);
  if (answer.status === 404 || answer.status === 403 || answer.status === 204) return undefined;
  if (!answer.ok) throw new Error(`${new URL(url).host}: ${answer.status}`);
  return answer;
}
