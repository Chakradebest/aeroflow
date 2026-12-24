// Checks the real app, window and all. Build it first: npm run app:debug
// `node tools/smoke.mjs timer` runs only the checks whose name contains "timer".
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, newFolder, sessionRow, sleep, sql, until } from './app-driver.mjs';

const only = process.argv[2] ?? '';
/** Two at once: quick enough, and easy on the computer. SMOKE_LANES changes it. */
const LANES = Number(process.env.SMOKE_LANES ?? 2);

const kept = (folder, key) =>
  sql(folder, (db) => {
    const row = db.prepare('SELECT value FROM kept WHERE key = ?').get(key);
    return row && JSON.parse(row.value);
  });
const keep = (folder, key, value) =>
  sql(folder, (db) =>
    db.prepare('INSERT OR REPLACE INTO kept VALUES (?, ?)').run(key, value),
  );
const log = (folder) => sql(folder, (db) => db.prepare('SELECT * FROM log').all());

/** Sixty flights over the last months, always the same ones. */
export function fillLog(folder) {
  const place = (code, city, lat, lon) => ({ code, city, name: city, lat, lon });
  const cities = [place('JFK', 'New York', 40.6, -73.8), place('HND', 'Tokyo', 35.5, 139.8), place('NCE', 'Nice', 43.7, 7.2), place('SIN', 'Singapore', 1.4, 104), place('ZRH', 'Zurich', 47.5, 8.5)];
  const planes = [['KL', 'KLM', 'Boeing 787-9'], ['SQ', 'Singapore Airlines', 'Airbus A350-900'], ['LH', 'Lufthansa', 'Airbus A320neo'], ['EK', 'Emirates', 'Airbus A380-800']];
  const tasks = ['Thesis', 'Reading', 'Code review', 'Spanish', ''];
  sql(folder, (db) => {
    const add = db.prepare('INSERT INTO log (day, started_at, ended_at, focus_secs, outcome, task, category, plan, flight, flown_km) VALUES (?,?,?,?,?,?,?,?,?,?)');
    for (let i = 0; i < 60; i++) {
      const start = new Date();
      start.setHours(i % 7 === 3 ? 22 : 9 + (i % 9), (i * 7) % 60, 0, 0);
      start.setDate(start.getDate() - 1 - Math.floor(i * 1.4));
      const secs = (25 + ((i * 13) % 5) * 15) * 60;
      const [airline, airlineName, aircraft] = planes[(i * 3) % 4];
      const to = cities[(i * 2) % 5];
      const flight = i % 4 === 3 ? null : JSON.stringify({ number: `${airline}9${100 + i}`, airline, airlineName, aircraft, from: place('AMS', 'Amsterdam', 52.3, 4.8), to, cabin: 'economy', seat: 'window', seatNumber: '23A', sound: 'cabin' });
      const km = { JFK: 5850, HND: 9300, NCE: 980, SIN: 10500, ZRH: 600 }[to.code];
      const day = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
      add.run(day, start.getTime(), start.getTime() + secs * 1000, secs, i % 11 === 5 ? 'endedEarly' : 'completed', tasks[i % 5], '', '{"kind":"countdown","secs":3000}', flight, flight ? km : null);
    }
  });
}

/** A data folder in which this session is in progress. */
async function seeded(port, session) {
  const app = await launch({ port });
  await app.kill();
  keep(app.folder, 'session', sessionRow(session));
  return app.folder;
}

const shown = (app) => app.run(`document.querySelector('[role=timer] .visually-hidden')?.textContent`);
const seconds = (text) => text.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);

const checks = {
  async 'flight: take off, pause, resume, restart, end'(port) {
    const app = await launch({ port });
    await app.run(`document.querySelector('.quick-task input').focus()`);
    await app.type('Écrire “résumé” 飛行');
    await app.click('50 min');
    await app.click('Take off');
    await until('the timer', () => shown(app));
    await sleep(2200);
    const before = seconds(await shown(app));
    assert.ok(before >= 2996 && before <= 2999, `shows ${before} s after about 2 s`);
    // The keyboard works when no button has the focus.
    await app.run('document.activeElement.blur()');
    await app.key(' ', 'Space');
    await until('the pause', async () => (await app.text()).includes('On hold'));
    const paused = await shown(app);
    await sleep(2500);
    assert.equal(await shown(app), paused, 'time stands still while paused');
    await app.click('Resume');
    await sleep(1500);
    assert.ok(seconds(await shown(app)) < seconds(paused), 'and goes on afterwards');
    await app.click('Restart');
    await sleep(300);
    await app.click('Restart');
    await until('a fresh start', async () => seconds(await shown(app)) >= 2999);
    await app.click('End flight');
    await sleep(300);
    assert.match(await app.text(), /won't be logged/);
    await app.click('End flight');
    await until('home', async () => (await app.text()).includes('Take off'));
    assert.equal(log(app.folder).length, 0, 'under a minute is not kept');
    assert.equal(kept(app.folder, 'session'), undefined);
    return app;
  },

  async 'timer: lands on time while minimized'(port) {
    const folder = await seeded(port, { task: 'Hidden', secs: 1500, left: 9 });
    const app = await launch({ folder, port });
    const { startedAt } = kept(folder, 'session');
    await app.click('Minimize');
    await until('the landing', () => log(folder).length === 1);
    const late = Date.now() - (startedAt + 1_500_000);
    const [row] = log(folder);
    assert.equal(row.ended_at, startedAt + 1_500_000, 'logged to the millisecond');
    assert.equal(row.focus_secs, 1500);
    assert.ok(late >= 0 && late < 1500, `noticed ${late} ms after landing`);
    return app;
  },

  async 'timer: lands on time while the interface is frozen'(port) {
    const folder = await seeded(port, { task: 'Frozen', secs: 1500, left: 8 });
    const app = await launch({ folder, port });
    const { startedAt } = kept(folder, 'session');
    const wake = startedAt + 1_500_000 + 4000;
    const frozen = app.run(`while (Date.now() < ${wake});`);
    await until('the landing', () => log(folder).length === 1);
    assert.ok(Date.now() < wake, 'logged before the interface came back');
    await frozen;
    await app.click('Active flight');
    await until('the news', async () => (await app.text()).includes("You've landed"));
    return app;
  },

  async 'recovery: a crash continues, a long absence waits'(port) {
    const folder = await seeded(port, { task: 'Crash', secs: 3000, left: 2000 });
    let app = await launch({ folder, port });
    await sleep(11_000);
    await app.kill();
    app = await launch({ folder, port });
    let session = kept(folder, 'session');
    assert.equal(session.pausedAt, null, 'back within 45 s: nothing was lost');
    assert.equal(session.pausedMs, 0);
    await app.kill();

    keep(folder, 'session', sessionRow({ task: 'Away', secs: 3000, left: 2000, seenAgo: 1_800_000 }));
    app = await launch({ folder, port });
    await until('the question', async () => (await app.text()).includes('AeroFlow was closed at'));
    await app.shot('interrupted');
    await app.click('Resume flight');
    await until('the timer', () => shown(app));
    const left = seconds(await shown(app));
    assert.ok(left >= 1995 && left <= 2000, `${left} s left, as when it was last seen`);
    await app.kill();

    keep(folder, 'session', sessionRow({ task: 'Away', secs: 3000, left: 2000, seenAgo: 600_000 }));
    app = await launch({ folder, port });
    await app.click('Count the time away');
    await until('the timer', () => shown(app));
    const counted = seconds(await shown(app));
    assert.ok(counted >= 1395 && counted <= 1400, `${counted} s left after counting 10 min`);
    session = kept(folder, 'session');
    assert.equal(session.interrupted, false);
    return app;
  },

  async 'settings: apply at once and survive a restart'(port) {
    let app = await launch({ port });
    const { folder } = app;
    await app.key(',', 'Comma', 2);
    await app.click('Sunset');
    await app.click('115%');
    await app.click('Frosted');
    const look = `[document.documentElement.dataset.surface, document.documentElement.style.fontSize,
      document.documentElement.style.getPropertyValue('--canvas')].join()`;
    assert.equal(await app.run(look), 'frosted,115%,#190b1a');
    await app.shot('sunset-settings');
    // Closed right after a change, faster than settings are normally saved.
    await app.click('Reduced');
    await app.close();
    assert.equal(kept(folder, 'preferences').motion, 'reduced');
    app = await launch({ folder, port });
    assert.equal(await app.run(look), 'frosted,115%,#190b1a');
    assert.equal(await app.run('document.documentElement.dataset.still'), 'true');
    return app;
  },

  async 'route: plan by keyboard, board, fly and land'(port) {
    const app = await launch({ port });
    const { folder } = app;
    const pick = async (label, typed, code) => {
      await app.run(`[...document.querySelectorAll('.airport')]
        .find((e) => e.querySelector('label').textContent === '${label}').querySelector('input').focus()`);
      await app.type(typed);
      await until(typed, () => app.run(`document.querySelector('[role=option] .airport-code')?.textContent === '${code}'`));
      await app.key('Enter', 'Enter');
    };
    const facts = () => app.run(`document.querySelector('.pass').innerText`);
    await app.key('2', 'Digit2', 2);
    await until('the form', () => app.run(`Boolean(document.querySelector('.airport'))`));
    assert.equal(
      await app.run(`[...document.querySelectorAll('button')].find((b) => b.innerText.includes('boarding pass')).disabled`),
      true, 'no pass without a destination');
    await pick('From', 'schiphol', 'AMS');
    await pick('To', 'new york jfk', 'JFK');
    await sleep(2500);
    await app.shot('create');
    assert.match(await app.text(), /5,8\d\d km|5.8\d\d km/);
    await app.click('Business');
    await app.click('Get boarding pass');
    await until('the pass', () => app.run(`Boolean(document.querySelector('.pass'))`));
    await sleep(1200);
    await app.shot('pass');
    for (const text of ['KLM', 'AMS', 'JFK', 'KL9', 'Boeing 787-9', 'Business', '50 min', 'not a ticket'])
      assert.ok((await facts()).includes(text), `the pass says ${text}`);
    assert.match(await facts(), /Seat\s+\d+[A-K]\b/, 'a seat with a number');
    await app.send('Emulation.setDeviceMetricsOverride', { width: 760, height: 560, deviceScaleFactor: 1, mobile: false });
    await sleep(400);
    assert.ok(
      await app.run(`(() => { const p = document.querySelector('.pass').getBoundingClientRect();
        return p.left >= document.querySelector('.navigation').getBoundingClientRect().right && p.right <= innerWidth; })()`),
      'the pass fits in the smallest window');
    await app.shot('pass-small');
    await app.send('Emulation.clearDeviceMetricsOverride');
    await sleep(300);
    await app.click('Board and take off');
    await sleep(500);
    await app.shot('tearing');
    await until('the flight', () => app.run(`Boolean(document.querySelector('.flight-card'))`));
    await sleep(3000);
    await app.shot('route-start');
    await app.kill();

    // Move it to the middle, and then to just before landing.
    const at = (left) => {
      const session = kept(folder, 'session');
      const now = Date.now();
      keep(folder, 'session', JSON.stringify({ ...session, startedAt: now - (3000 - left) * 1000, lastSeen: now, pausedMs: 0 }));
    };
    at(1600);
    let next = await launch({ folder, port: port + 7 });
    await next.click('Active flight, in progress');
    await until('cruising', async () => (await next.text()).includes('Cruising at 11'));
    await sleep(3000);
    await next.shot('route-middle');
    await next.kill();
    at(8);
    next = await launch({ folder, port: port + 8 });
    await next.click('Active flight, in progress');
    await until('the landing', () => log(folder).length === 1);
    await until('the welcome', async () => (await next.text()).includes('Welcome to New York'));
    const [row] = log(folder);
    assert.equal(JSON.parse(row.flight).to.code, 'JFK');
    assert.ok(Math.abs(row.flown_km - 5850) < 20, `${row.flown_km} km`);
    await next.click('FlightLog');
    await until('the log', async () => (await next.text()).includes('Amsterdam to New York'));
    await sleep(800);
    await next.shot('route-log');
    return next;
  },

  async 'earth: day and night follow the clock while the app is open'(port) {
    const app = await launch({ port });
    // This window can be told another time. Noon in the middle of the view, or midnight.
    await app.send('Page.addScriptToEvaluateOnNewDocument', { source: `{
      const Real = Date; globalThis.shift = 0;
      globalThis.Date = class extends Real {
        constructor(...given) { given.length ? super(...given) : super(Real.now() + shift); }
        static now() { return Real.now() + shift; }
      };
      globalThis.setHour = (utc) => {
        const noon = 12 + new Real().getTimezoneOffset() / 60;
        const to = new Real(Real.now()); to.setUTCHours(noon + utc, 0, 0, 0);
        globalThis.shift = to - Real.now();
      };
      setHour(0);
    }` });
    await sleep(2500);
    await app.send('Page.reload');
    await until('the Earth', () => app.run(`document.querySelector('canvas')?.dataset.visible === 'true'`));
    await sleep(2500);
    const brightness = async () => {
      const { data } = await app.send('Page.captureScreenshot', { format: 'png' });
      return app.run(`new Promise((done) => {
        const image = new Image();
        image.onload = () => {
          const canvas = document.createElement('canvas'); canvas.width = canvas.height = 32;
          const context = canvas.getContext('2d');
          const { width: w, height: h } = image;
          context.drawImage(image, w * 0.45, h * 0.3, w * 0.25, h * 0.35, 0, 0, 32, 32);
          const pixels = context.getImageData(0, 0, 32, 32).data;
          done(pixels.reduce((sum, value, i) => sum + (i % 4 < 3 ? value : 0), 0) / (32 * 32 * 3));
        };
        image.src = 'data:image/png;base64,${data}';
      })`);
    };
    const noon = await brightness();
    await app.run('setHour(12)');
    // Nothing is reloaded: the sun is looked up again every 20 seconds.
    await until('night', async () => (await brightness()) < noon / 3, 25_000);
    return app;
  },

  async 'world: nothing goes online before it is allowed'(port) {
    const app = await launch({ port });
    await app.send('Network.enable');
    const outside = new Set();
    app.on('Network.requestWillBeSent', ({ request }) => {
      const { hostname, protocol } = new URL(request.url);
      if (protocol.startsWith('http') && !hostname.endsWith('.localhost')) outside.add(hostname);
    });
    await app.click('Explore Earth');
    await until('the world', () => app.run('Boolean(globalThis.aeroflowWorld)'));
    await sleep(4000);
    assert.deepEqual([...outside], [], 'no request before the switch');
    assert.equal(kept(app.folder, 'preferences')?.online ?? false, false);
    await app.click('Turn on online maps');
    await sleep(2500);
    await app.click('Amsterdam');
    await until('buildings', () => app.run('aeroflowWorld.state.buildings > 3'), 40_000);
    await until('the credit', async () => (await app.text()).includes('OpenStreetMap'), 20_000);
    // Names can be left out, and full screen shows nothing but the picture and its credits.
    await app.click('Place names');
    await app.click('Full screen');
    await until('full screen', () => app.run('innerHeight >= screen.height - 1'));
    assert.equal(await app.run(`document.querySelector('.explore-panel').offsetParent === null`), true);
    await app.key('Escape', 'Escape');
    await until('the window again', () => app.run('innerHeight < screen.height - 1'));
    return app;
  },

  async 'keys: a key is used, but never seen by the interface'(port) {
    const { createServer } = await import('node:http');
    const asked = [];
    const server = createServer((request, response) => {
      asked.push(request.url);
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ asset: { version: '1.0' }, geometricError: 1, root: {
        boundingVolume: { sphere: [0, 0, 0, 7e6] }, geometricError: 0, refine: 'REPLACE' } }));
    });
    await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
    process.env.AEROFLOW_TEST_MAPS = `http://127.0.0.1:${server.address().port}`;
    const secret = `AIza-smoke-${Date.now()}`;
    const app = await launch({ port });
    delete process.env.AEROFLOW_TEST_MAPS;
    try {
      const seen = [];
      await app.send('Network.enable');
      app.on('Network.requestWillBeSent', ({ request }) => seen.push(request.url));
      await app.click('Settings');
      await app.click('Earth');
      await app.click('Online maps');
      await until('the field', () => app.run(`Boolean(document.querySelector('.key input'))`));
      await app.run(`document.querySelector('.key input').focus()`);
      await app.type(secret);
      await app.click('Save');
      await until('it is saved', async () => (await app.text()).includes('Saved'));
      await app.click('Explore Earth');
      await app.click('Photo cities');
      await until('the request', () => asked.some((url) => url.startsWith('/v1/3dtiles/root.json')));
      assert.ok(asked.some((url) => url.includes(`key=${secret}`)), 'the service got the real key');
      assert.ok(!seen.some((url) => url.includes(secret)), 'the interface never sent it');
      assert.ok(!JSON.stringify(kept(app.folder, 'preferences')).includes(secret), 'nor is it in the settings');
      app.errors.length = 0; // The stand-in has no pictures to give.
    } finally {
      await app.click('Settings');
      await app.click('Earth');
      if ((await app.text()).includes('Saved')) await app.click('Remove');
      await until('it is gone', async () => !(await app.text()).includes('Saved'));
      server.close();
    }
    return app;
  },

  async 'radar: shows what is reported, says what is not, and survives failures'(port) {
    const { createServer } = await import('node:http');
    let failing = false;
    const server = createServer((request, response) => {
      if (failing) {
        response.statusCode = 503;
        return response.end();
      }
      response.setHeader('x-ratelimit-remaining', '42');
      if (request.url.includes('routeset')) return response.end('');
      response.end(JSON.stringify({ now: Date.now(), ac: [
        { hex: '484c1a', flight: 'KLM1023 ', r: 'PH-BHA', t: 'B789', alt_baro: 35000, gs: 480, track: 90, lat: 50, lon: 5, seen_pos: 1 },
        { hex: 'aaaaaa', lat: 50.4, lon: 5.6, seen_pos: 3 },
      ] }));
    });
    await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
    process.env.AEROFLOW_TEST_RADAR = `http://127.0.0.1:${server.address().port}`;
    const app = await launch({ port });
    delete process.env.AEROFLOW_TEST_RADAR;
    try {
      await app.click('Live radar');
      assert.match(await app.text(), /sees your IP address/);
      await app.click('Show a demonstration');
      await until('the warning', async () => (await app.text()).includes('These flights are made up'));
      await app.click('Settings');
      await app.click('Earth');
      await app.click('Online maps');
      await app.click('Live radar');
      await app.click('Demonstration');
      await until('two aircraft', async () => (await app.text()).includes('2 aircraft'));
      await until('the end of the demonstration', async () => !(await app.text()).includes('made up'));
      assert.match(await app.text(), /42 requests left today/);
      await app.run(`document.querySelector('#radar-text').focus()`);
      await app.type('klm1023');
      await app.click('Find');
      await until('its details', async () => (await app.text()).includes('PH-BHA'));
      const details = await app.run(`document.querySelector('.radar-details').innerText`);
      for (const fact of ['Boeing 787-9', 'KLM', '10,668 m', '889 km/h']) assert.ok(details.includes(fact), fact);
      assert.match(details, /Climbing\s+Not reported/);
      failing = true;
      await until('the failure', async () => (await app.text()).includes('answered with an error (503)'), 25_000);
      assert.ok((await app.text()).includes('PH-BHA'), 'what was known stays');
    } finally {
      server.close();
    }
    return app;
  },

  async 'aircraft: the library shows models, and the cameras follow one'(port) {
    const folder = newFolder();
    const first = await launch({ folder, port });
    await first.click('Aircraft library');
    await until('the list', () => first.run(`document.querySelectorAll('.library-list label').length >= 34`));
    await first.click('Airbus A380-800');
    await until('its facts', async () => (await first.text()).includes('Range 14,800 km'));
    assert.match(await first.text(), /checked against the maker's drawings/i);
    await sleep(1500);
    await first.shot('library');
    assert.deepEqual(first.errors, []);
    await first.kill();
    const place = (code, lat, lon) => ({ code, city: code, name: code, lat, lon });
    keep(folder, 'preferences', JSON.stringify({ online: true }));
    keep(folder, 'session', JSON.stringify({ ...JSON.parse(sessionRow({ secs: 3000, left: 1500 })), flight: {
      number: 'EK9001', airline: 'EK', airlineName: 'Emirates', aircraft: 'Airbus A380-800', cabin: 'economy', seat: 'window',
      from: place('ZRH', 47.46, 8.55), to: place('NCE', 43.66, 7.22) } }));
    const app = await launch({ folder, port: port + 7 });
    await app.click('Active flight, in progress');
    for (const camera of ['follow', 'side', 'above', 'outside', 'free', 'globe']) {
      await app.run(`(() => { const s = document.querySelector('.view-choice');
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${camera}');
        s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      if (camera === 'follow') await until('the aircraft', () => app.run('globalThis.aeroflowWorld?.state.craft'), 25_000);
      await sleep(700);
    }
    return app;
  },

  async 'cabin: a seat from the map gets its own view, and goes on the ticket'(port) {
    const app = await launch({ port });
    await app.click('Cabins and seats');
    await until('the cabin', () => app.run(`globalThis.aeroflowCabin?.state.shown === 'KL 787-9 0'`), 20_000);
    const sit = (id) => app.run(`document.querySelector('[data-seat="${id}"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))`);
    const eye = async () => {
      // Until it sits still. On a busy computer that takes longer.
      let last;
      for (;;) {
        await sleep(900);
        const now = await app.run('aeroflowCabin.state.eye');
        if (last && Math.hypot(now.x - last.x, now.y - last.y) < 0.02) return now;
        last = now;
      }
    };
    await sit('1A');
    const front = await eye();
    await sit('30K');
    const back = await eye();
    assert.ok(front.x - back.x > 20, 'a front seat is far ahead of a rear one');
    assert.ok(front.y > 1.5 && back.y < -1.5, 'A is on the left, K on the right');
    // By keyboard as well.
    await app.run(`document.querySelector('[data-seat="30K"]').focus()`);
    await app.key('ArrowLeft');
    assert.equal(await app.run(`document.querySelector('.seat-map [aria-selected=true]').dataset.seat`), '30J');
    await app.click('Walk');
    const before = await eye();
    await app.run(`dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }))`);
    await sleep(2500);
    await app.run(`dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }))`);
    const after = await eye();
    assert.ok(before.x - after.x > 1.5, 'walks along the aisle');
    assert.ok(Math.abs(after.y - before.y) < 0.4, 'and not through the seats');
    await app.click('Cockpit');
    await until('the cockpit', () => app.run(`aeroflowCabin.state.shown === 'cockpit 787'`), 20_000);
    await app.click('Sit');
    await until('the cabin again', () => app.run(`aeroflowCabin.state.shown === 'KL 787-9 0'`), 20_000);
    await sit('27A');
    await sleep(300);
    await app.click('Take this seat');
    await until('the ticket', async () => (await app.text()).includes('You sit in 27A'));
    return app;
  },

  async 'sound: plays, mixes, fades, and is remembered'(port) {
    const folder = newFolder();
    const app = await launch({ folder, port });
    const loud = () => app.run('aeroflowSound.measure()');
    await app.click('Sound library');
    assert.equal(await loud(), 0, 'silent until asked');
    await app.click('Fade in and out').catch(() => {});
    await app.click('Rain');
    await until('rain', async () => (await loud()) > 0.004, 20_000);
    await app.click('Deep focus');
    await until('two other sounds', async () => /Brown noise[\s\S]*Boeing 777/.test(await app.run(`document.querySelector('.mix-lines').innerText`)));
    await app.run(`(() => { const f = document.querySelector('.mix-save input');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(f, 'Thesis');
      f.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await app.click('Save');
    await sleep(6000);
    assert.ok((await loud()) > 0.004, 'still playing after the crossfade');
    await app.click('Pause');
    await until('silence', async () => (await loud()) < 0.0005, 12_000);
    await sleep(600);
    assert.deepEqual(app.errors, []);
    await app.kill();
    const again = await launch({ folder, port: port + 7 });
    await again.click('Sound library');
    assert.match(await again.text(), /Thesis/);
    assert.match(await again.text(), /Brown noise/);
    return again;
  },

  async 'departures: leave by themselves, or count as missed'(port) {
    const folder = newFolder();
    const first = await launch({ folder, port });
    // On a busy computer the first click can come before the screen listens.
    await until('the dialog', async () => {
      if (await first.run(`document.querySelector('dialog[open]') !== null`)) return true;
      await first.click('Start later');
      await sleep(600);
      return false;
    });
    await first.click('Plan it');
    await until('the plan', async () => (await first.run(`document.querySelectorAll('.departures li').length`)) === 1);
    await first.run(`document.querySelector('.departures button').click()`);
    await until('its end', async () => (await first.run(`document.querySelectorAll('.departures li').length`)) === 0);
    assert.deepEqual(first.errors, []);
    await first.kill();
    const plan = (at, task, days = []) => JSON.stringify({ id: 0, at, days, task, category: '', plan: { kind: 'countdown', secs: 1500 }, flight: null, missed: false });
    sql(folder, (db) => {
      const add = db.prepare('INSERT INTO departures (body) VALUES (?)');
      add.run(plan(Date.now() - 3_600_000, 'Too late'));
      add.run(plan(Date.now() + 9000, 'Right on time'));
    });
    const app = await launch({ folder, port: port + 7 });
    await until('the missed one', async () => /Too late[\s\S]*Missed/.test(await app.text()));
    assert.equal(sql(folder, (db) => db.prepare("SELECT count(*) AS n FROM kept WHERE key = 'session'").get()).n, 0, 'nothing started for it');
    await until('take-off', async () => {
      const row = sql(folder, (db) => db.prepare("SELECT value FROM kept WHERE key = 'session'").get());
      return row && JSON.parse(row.value).task === 'Right on time';
    }, 20_000);
    await until('the screen', async () => (await app.text()).includes('In the air'));
    return app;
  },

  async 'log: search, calendar, statistics and achievements agree'(port) {
    const folder = newFolder();
    const first = await launch({ folder, port });
    await first.kill();
    fillLog(folder);
    const app = await launch({ folder, port: port + 7 });
    await app.click('FlightLog');
    const lines = () => app.run(`document.querySelectorAll('.log-day li').length`);
    await until('the flights', async () => (await lines()) === 60);
    await app.run(`document.querySelector('[aria-label="Search your flights"]').focus()`);
    await app.type('tokyo');
    await until('only some', async () => (await lines()) > 0 && (await lines()) < 60);
    await sleep(900);
    await app.shot('log');
    await app.click('Show all');
    await app.click('Calendar');
    assert.ok((await app.run(`document.querySelectorAll('.calendar-days button:not(:disabled)').length`)) > 0);
    await app.click('Statistics');
    await until('the chart', () => app.run(`document.querySelectorAll('.bars-plot li').length === 12`));
    const said = await app.text();
    const secs = sql(folder, (db) => db.prepare('SELECT sum(focus_secs) AS n FROM log').get()).n;
    assert.ok(said.includes(`${Math.floor(secs / 3600)} h`), 'the total is that of the file');
    await sleep(900);
    await app.shot('statistics');
    await app.click('Achievements');
    await until('one reached', async () => (await app.run(`document.querySelectorAll('.achievements [data-reached]').length`)) >= 3);
    await app.shot('achievements');
    return app;
  },

  async 'panel: a small window shows the same flight'(port) {
    const folder = await seeded(port, { secs: 3000, left: 1500 });
    const app = await launch({ folder, port: port + 7 });
    await app.click('Small window');
    const pages = async () => (await (await fetch(`http://127.0.0.1:${port + 7}/json/list`)).json()).filter(({ url }) => url.includes('#panel'));
    await until('the small window', async () => (await pages()).length === 1);
    const socket = new WebSocket((await pages())[0].webSocketDebuggerUrl);
    await new Promise((ready) => socket.addEventListener('open', ready, { once: true }));
    let id = 0;
    const ask = (expression) =>
      new Promise((done) => {
        const own = ++id;
        const listen = ({ data }) => {
          const answer = JSON.parse(data);
          if (answer.id !== own) return;
          socket.removeEventListener('message', listen);
          done(answer.result.result.value);
        };
        socket.addEventListener('message', listen);
        socket.send(JSON.stringify({ id: own, method: 'Runtime.evaluate', params: { expression } }));
      });
    await until('the clock in it', async () => /^2[45]:\d\d/.test(await ask(`document.querySelector('.panel-clock')?.textContent ?? ''`)));
    await ask(`document.querySelector('[aria-label="Pause"]').click()`);
    await until('the pause in the main window', async () => (await app.text()).includes('On hold'));
    await ask(`document.querySelector('[aria-label="Close this panel"]').click()`);
    await until('its end', async () => (await pages()).length === 0);
    assert.ok((await app.text()).includes('On hold'), 'the main window goes on');
    socket.close();
    return app;
  },

  async 'pass: the stub is torn off by hand, and a surprise stays one'(port) {
    const app = await launch({ port });
    await app.click('Create flight');
    await app.run(`document.querySelector('.airport-box input').focus()`);
    await app.type('AMS');
    await until('the airport', async () => (await app.text()).includes('Amsterdam'));
    await app.key('Enter', 'Enter');
    await app.click('Draw a destination');
    await until('the draw', async () => (await app.text()).includes('A surprise'));
    await app.click('Get boarding pass');
    await until('the pass', async () => (await app.text()).includes('???'));
    await sleep(900);
    const at = await app.run(`(() => { const r = document.querySelector('.pass-stub').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height * 0.8 }; })()`);
    const mouse = (type, by) => app.send('Input.dispatchMouseEvent', { type, x: at.x + by, y: at.y + by / 6, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
    const pull = async (from, to) => {
      for (let by = from; by <= to; by += 10) await mouse('mouseMoved', by);
    };
    // Half a pull only tears half of it.
    await mouse('mousePressed', 0);
    await pull(0, 90);
    await mouse('mouseReleased', 90);
    await sleep(700);
    assert.ok((await app.text()).includes('Boarding pass'), 'still on the ground');
    const torn = await app.run(`Number(document.querySelector('.pass-stub').style.getPropertyValue('--torn'))`);
    assert.ok(torn > 0.2 && torn < 0.7, `half torn: ${torn}`);
    await mouse('mousePressed', 0);
    await pull(0, 260);
    await mouse('mouseReleased', 260);
    await until('take-off', async () => (await app.text()).includes('End flight'), 6000);
    const { flight } = kept(app.folder, 'session');
    assert.equal(flight.mystery, true);
    assert.ok(!(await app.text()).includes(flight.to.city), 'the destination is a secret');
    return app;
  },

  async 'glass: the drop flows, slides and marks one thing'(port) {
    const app = await launch({ port });
    const drop = () => app.run(`(() => { const d = document.querySelector('.nav-items .flow-drop').getBoundingClientRect(); const c = document.querySelector('.nav-item[aria-current]').getBoundingClientRect(); return Math.abs(d.y - c.y) + Math.abs(d.height - c.height); })()`);
    await app.click('Statistics');
    await until('the drop at its place', async () => (await drop()) < 1.5);
    // Pressed and slid along the bar, it opens what lies under it.
    const middle = (name) => app.run(`(() => { const r = document.querySelector('[aria-label="${name}"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    const [from, to] = [await middle('Statistics'), await middle('Sound library')];
    const mouse = (type, y) => app.send('Input.dispatchMouseEvent', { type, x: from.x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
    await mouse('mousePressed', from.y);
    for (let i = 1; i <= 10; i++) await mouse('mouseMoved', from.y + ((to.y - from.y) * i) / 10);
    await mouse('mouseReleased', to.y);
    await until('the other screen', () => app.run(`document.querySelector('.nav-item[aria-current]').getAttribute('aria-label') === 'Sound library'`));
    await until('the drop there', async () => (await drop()) < 1.5);
    // Touches are soft: never loud, never sharp.
    const loud = await app.run(`(async () => {
      const { makeRoom, makeSound } = globalThis.aeroflowTouch;
      const found = {};
      for (const what of ['press', 'select', 'pass', 'on', 'off', 'open', 'flow', 'board', 'takeoff', 'hold', 'resume', 'break', 'landed']) {
        const context = new OfflineAudioContext(2, 48000 * 3, 48000);
        makeSound(makeRoom(context, 0.6 ** 1.5 * 2.6), what);
        const [samples] = [(await context.startRendering()).getChannelData(0)];
        let [most, step] = [0, 0];
        for (let i = 1; i < samples.length; i++) { most = Math.max(most, Math.abs(samples[i])); step = Math.max(step, Math.abs(samples[i] - samples[i - 1])); }
        found[what] = [most, step];
      }
      return found;
    })()`);
    for (const [what, [most, step]] of Object.entries(loud)) {
      assert.ok(most > 0.01 && most < 0.5, `${what} is as loud as it should be: ${most.toFixed(3)}`);
      assert.ok(step < most * 0.3, `${what} starts softly: ${(step / most).toFixed(3)}`);
    }
    // Icon, theme and colors of the Earth outlive a restart.
    await app.click('Settings');
    await app.click('Paper Plane');
    await app.click('Timeless');
    await app.click('Harbor');
    await until('both saved', () => { const p = kept(app.folder, 'preferences'); return p?.icon === 'plane' && p.theme === 'harbor'; });
    await app.kill();
    const again = await launch({ folder: app.folder, port: port + 7 });
    assert.ok(await again.run(`document.querySelector('.title-bar img').src.endsWith('/icons/plane.svg')`));
    return again;
  },

  async 'tray: closing during a flight keeps it going, otherwise it quits'(port) {
    const folder = await seeded(port, { task: 'Tray', secs: 1500, left: 12 });
    const app = await launch({ folder, port });
    await app.click('Close');
    await until('the landing', () => log(folder).length === 1, 20_000);
    assert.equal(app.child.exitCode, null, 'still running by the clock');
    await app.click('Close');
    await until('the end', () => app.child.exitCode !== null);
    return app;
  },

  async 'data: a damaged file is reported, not replaced'(port) {
    const folder = newFolder();
    mkdirSync(folder, { recursive: true });
    const garbage = 'this is not a database, but someone may still want it back'.repeat(40);
    writeFileSync(join(folder, 'aeroflow.db'), garbage);
    const app = await launch({ folder, port });
    await until('the message', async () => (await app.text()).includes("couldn't open its data"));
    const { readFileSync } = await import('node:fs');
    assert.equal(readFileSync(join(folder, 'aeroflow.db'), 'utf8'), garbage);
    app.errors.length = 0; // The interface logs this one on purpose.
    return app;
  },

  async 'screens: every one opens, by mouse and keyboard, at every size'(port) {
    const app = await launch({ port });
    const names = await app.run(
      `[...document.querySelectorAll('.nav-items .nav-item')].map((e) => e.getAttribute('aria-label'))`,
    );
    assert.equal(names.length, 12);
    const sizes = [
      [760, 560],
      [1360, 860],
      [2560, 1400],
    ];
    for (const [width, height] of sizes) {
      await app.send('Emulation.setDeviceMetricsOverride', {
        ...{ width, height, deviceScaleFactor: 1, mobile: false },
      });
      for (const name of names) {
        await app.click(name);
        await sleep(120);
        const outside = await app.run(`[...document.querySelectorAll('main .glass, main button, main input')]
          .filter((e) => !e.closest('.scroll') && e.offsetParent)
          .filter((e) => { const r = e.getBoundingClientRect();
            return r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 30; })
          .map((e) => e.className || e.tagName).join()`);
        assert.equal(outside, '', `${name} fits in ${width} × ${height}`);
      }
    }
    await app.send('Emulation.clearDeviceMetricsOverride');
    await app.key('1', 'Digit1', 2);
    await app.key('Tab', 'Tab');
    assert.equal(await app.run(`document.activeElement !== document.body`), true);
    await app.key('F11', 'F11');
    await until('fullscreen', () => app.run('innerHeight >= screen.height - 1'));
    await app.key('F11', 'F11');
    await until('the window again', () => app.run('innerHeight < screen.height - 1'));
    return app;
  },

  // Needs the internet. A long flight, with the map on Night: there must be land and houses all the same, and the
  // picture must not stop while the photos on the roofs get sharper.
  'take-off with real land': async (port) => {
    const folder = newFolder();
    const first = await launch({ folder, port });
    await sleep(1200);
    await first.kill();
    const place = (code, lat, lon) => ({ code, city: code, name: code, lat, lon });
    const row = JSON.parse(sessionRow({ secs: 36_000, left: 35_975 }));
    const flight = { number: 'XX9', airline: 'KL', airlineName: 'KLM', aircraft: 'Boeing 787-10', cabin: 'business', seat: 'window', from: place('AMS', 52.3086, 4.7639), to: place('CEI', 19.9523, 99.8829) };
    sql(folder, (db) => {
      const keep = db.prepare('INSERT OR REPLACE INTO kept VALUES (?, ?)');
      keep.run('preferences', JSON.stringify({ online: true, mapMode: 'night', touchSounds: false, momentSounds: false, crew: false }));
      keep.run('session', JSON.stringify({ ...row, flight }));
    });
    const app = await launch({ folder, port });
    await app.click('Active flight, in progress');
    await until('the cameras', () => app.run(`!!document.querySelector('.view-choice')`));
    await app.run(`(() => { const s = document.querySelector('select[aria-label="Camera"]');
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'rear'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await until('houses', () => app.run('globalThis.aeroflowWorld?.state.buildings > 3'), 60_000);
    assert.ok((await app.run('aeroflowWorld.state.layers')) >= 3, 'photos of the ground lie on it');
    await until('the climb', () => app.run('aeroflowWorld.state.pose.above > 250'), 90_000);
    const before = await app.run('aeroflowWorld.state.pose.flown');
    await sleep(3000);
    assert.ok((await app.run('aeroflowWorld.state.pose.flown')) > before, 'it is still drawn');
    assert.equal(await app.run(`document.querySelector('.flight-problem')?.textContent ?? ''`), '');
    return app;
  },
};

// The longest first, so the lanes end at about the same time.
const LONGEST = ['take-off with real land', 'route', 'earth', 'recovery'];
const queue = Object.entries(checks)
  .filter(([name]) => name.includes(only))
  .sort(([a], [b]) => rank(a) - rank(b));
function rank(name) {
  const at = LONGEST.indexOf(name.split(':')[0]);
  return at < 0 ? LONGEST.length : at;
}
let failed = 0;
async function lane(index) {
  for (let port = 9400 + index * 20; queue.length; port++) {
    const [name, check] = queue.shift();
    const start = Date.now();
    let app;
    try {
      app = await check(port);
      assert.deepEqual(app.errors, [], 'no errors in the console');
      console.log(`ok    ${name} (${((Date.now() - start) / 1000).toFixed(0)} s)`);
    } catch (error) {
      failed++;
      console.log(`FAIL  ${name}\n      ${error.message.split('\n').join('\n      ')}`);
    }
    if (app && app.child.exitCode === null) await app.kill();
  }
}
await Promise.all(Array.from({ length: LANES }, (_, index) => lane(index)));
process.exit(failed ? 1 : 0);
