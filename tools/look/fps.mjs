import { launch, newFolder, sessionRow, sleep, sql, until } from '../app-driver.mjs';
const folder = newFolder(); const first = await launch({ folder, port: 9681 }); await sleep(1200); await first.kill();
const keep = (key, value) => sql(folder, (db) => db.prepare('INSERT OR REPLACE INTO kept VALUES (?, ?)').run(key, value));
const place = (code, lat, lon) => ({ code, city: code, name: code, lat, lon });
for (const [name, left] of [['cruise', 3000], ['landing', 110]]) {
keep('preferences', JSON.stringify({ online: true, touchSounds: false, momentSounds: false, frameRate: 240, ...JSON.parse(process.argv[2] ?? '{}') }));
keep('session', JSON.stringify({ ...JSON.parse(sessionRow({ secs: 6000, left })), flight: { number: 'XX9', airline: 'KL', airlineName: 'x', aircraft: 'Boeing 787-9', cabin: 'economy', seat: 'window', from: place('CDG', 49.0097, 2.5479), to: place('NCE', 43.6584, 7.2159) } }));
const app = await launch({ folder, port: 9682 });
await app.click('Maximize').catch(() => {});
await app.click('Active flight, in progress'); await until('views', () => app.run(`!!document.querySelector('.view-choice')`));
const view = (c) => app.run(`(() => { const s = document.querySelector('.view-choice'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${c}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
for (const c of ['follow', 'wide', 'seat']) { await view(c); await until('world', () => app.run('!!globalThis.aeroflowWorld'), 20000); await sleep(7000);
console.log(name, c, JSON.stringify(await app.run(`new Promise((done) => { const gaps = []; let last = 0; const from = performance.now(); const stop = aeroflowWorld.onFrame((now) => { if (last) gaps.push(now - last); last = now; if (now - from < 4000) return; stop(); gaps.sort((a, b) => a - b); done({ size: innerWidth * devicePixelRatio + 'x' + innerHeight * devicePixelRatio, fps: Math.round(gaps.length / 4), p95: Math.round(gaps[Math.floor(gaps.length * 0.95)]) }); }); })`))); }
console.log(await app.run('aeroflowWorld.card')); await app.kill(); }
process.exit(0);
