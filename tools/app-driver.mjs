// Starts the real AeroFlow with a data folder of its own, and drives it over the
// debugging port of WebView2. Needs a debug build: npm run app:debug
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const EXE = fileURLToPath(new URL('../target/debug/aeroflow.exe', import.meta.url));
export const SHOTS = fileURLToPath(new URL('../.smoke/', import.meta.url));
export { sleep };

/** Every window opened here is closed again, whatever happens. */
const open = new Set();
const closeAll = () => {
  for (const child of open) child.kill('SIGKILL');
};
process.on('exit', closeAll);
// A check that hangs must not leave windows drawing all night.
setTimeout(
  () => {
    console.error('Took too long. Everything was closed.');
    process.exit(2);
  },
  Number(process.env.MOST_SECONDS ?? 300) * 1000,
).unref();

export const newFolder = () => mkdtempSync(join(tmpdir(), 'aeroflow-smoke-'));

/** Runs SQL on the data file. The app must have made it once. */
export function sql(folder, work) {
  const db = new DatabaseSync(join(folder, 'aeroflow.db'));
  try {
    return work(db);
  } finally {
    db.close();
  }
}

export async function until(what, check, ms = 15_000) {
  const end = Date.now() + ms;
  for (;;) {
    const found = await check();
    if (found) return found;
    if (Date.now() > end) throw new Error(`Waited ${ms / 1000} s for ${what}`);
    await sleep(100);
  }
}

/** Windows stops drawing windows that nobody can see. Checks need them drawn all the same. */
const DRAW_ANYWAY =
  '--disable-features=CalculateNativeWinOcclusion,msWebOOUI,msPdfOOUI,msSmartScreenProtection --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling';

export async function launch({ folder = newFolder(), port, args = '' }) {
  const child = spawn(EXE, [], {
    stdio: 'ignore',
    env: {
      ...process.env,
      AEROFLOW_DATA_DIR: folder,
      WEBVIEW2_USER_DATA_FOLDER: join(folder, 'webview'),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} ${DRAW_ANYWAY} ${args}`,
    },
  });
  open.add(child);
  const exited = new Promise((resolve) => child.once('exit', resolve));
  exited.then(() => open.delete(child));
  const page = await until('the window', async () => {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      return pages.find(({ type, url }) => type === 'page' && url.includes('tauri.localhost') && !url.includes('#panel'));
    } catch {
      return undefined;
    }
  });
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let next = 0;
  const waiting = new Map();
  const errors = [];
  const heard = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      waiting.get(message.id)?.(message);
      waiting.delete(message.id);
    } else if (heard.has(message.method)) heard.get(message.method)(message.params);
    else if (message.method === 'Runtime.exceptionThrown')
      errors.push(message.params.exceptionDetails.exception?.description ?? 'exception');
    else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error')
      errors.push(message.params.args.map((a) => a.description ?? a.value).join(' '));
    else if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error')
      errors.push(message.params.entry.text);
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++next;
      waiting.set(id, ({ result, error }) => (error ? reject(new Error(error.message)) : resolve(result)));
      socket.send(JSON.stringify({ id, method, params }));
    });
  await Promise.all(['Runtime.enable', 'Log.enable', 'Page.enable'].map((method) => send(method)));

  const app = {
    folder,
    errors,
    send,
    on: (event, then) => heard.set(event, then),
    async run(expression) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? expression);
      return result.value;
    },
    text: () => app.run('document.body.innerText'),
    /** Clicks what has this name, for real: at its place, with the mouse. */
    async click(name, tries = 3) {
      let last;
      const place = await until(`"${name}" to hold still`, async () => {
        const at = await app.run(`(() => {
          const name = ${JSON.stringify(name)};
          const named = (e) => e.getAttribute('aria-label') === name || e.innerText?.trim() === name;
          const scope = document.querySelector('dialog[open]') ?? document;
          const found = [...scope.querySelectorAll('button, label, input[role=switch]')].find(named);
          if (!found) return null;
          found.scrollIntoView({ block: 'nearest' });
          const { x, y, width, height } = found.getBoundingClientRect();
          return { x: x + width / 2, y: y + height / 2 };
        })()`);
        const still = at && last && Math.hypot(at.x - last.x, at.y - last.y) < 1;
        last = at;
        return still && at;
      });
      const mouse = (type) =>
        send('Input.dispatchMouseEvent', { type, ...place, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...place });
      const choice = await app.run(`[...document.querySelectorAll('label')].some((e) =>
        e.innerText?.trim() === ${JSON.stringify(name)} && e.querySelector('input[type=radio]') !== null)`);
      await mouse('mousePressed');
      await mouse('mouseReleased');
      // A panel that is still arriving can swallow a click. A person would see that and click again.
      // Only choices can tell: a button may just have closed the window.
      if (!choice) return;
      await sleep(120);
      const missed = await app.run(`[...document.querySelectorAll('label')].some((e) =>
        e.innerText?.trim() === ${JSON.stringify(name)} && e.querySelector('input[type=radio]')?.checked === false)`);
      if (missed && tries > 1) await app.click(name, tries - 1);
    },
    type: (text) => send('Input.insertText', { text }),
    async key(key, code, modifiers = 0) {
      const text = key.length === 1 && !modifiers ? { text: key } : {};
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, modifiers, ...text });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers });
    },
    async shot(name) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      mkdirSync(SHOTS, { recursive: true });
      writeFileSync(join(SHOTS, `${name}.png`), Buffer.from(data, 'base64'));
    },
    /** As when the computer loses power. */
    async kill() {
      child.kill('SIGKILL');
      await exited;
    },
    exited,
    child,
  };
  app.close = async () => {
    await app.run('window.dispatchEvent(new Event("blur"))');
    await app.click('Close');
    await exited;
  };
  await until('the interface', () => app.run('Boolean(document.querySelector("main"))'));
  return app;
}

/** A countdown that has `left` seconds to go, for the session in the data file. */
export const sessionRow = ({ task = 'Seeded', secs = 1500, left = 600, seenAgo = 0, paused = false }) => {
  const now = Date.now();
  return JSON.stringify({
    task,
    category: '',
    plan: { kind: 'countdown', secs },
    startedAt: now - (secs - left) * 1000 - seenAgo,
    pausedMs: 0,
    pausedAt: paused ? now - seenAgo : null,
    lastSeen: now - seenAgo,
    interrupted: false,
  });
};
