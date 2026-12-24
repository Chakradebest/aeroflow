import { launch, newFolder, sessionRow, sleep, sql, until } from '../app-driver.mjs';
const folder = newFolder(); const first = await launch({ folder, port: 9681 }); await sleep(1200); await first.kill();
const keep = (key, value) => sql(folder, (db) => db.prepare('INSERT OR REPLACE INTO kept VALUES (?, ?)').run(key, value));
const place = (code, lat, lon) => ({ code, city: code, name: code, lat, lon });
keep('preferences', JSON.stringify({ online: true, touchSounds: false, momentSounds: false, crew: false }));
keep('session', JSON.stringify({ ...JSON.parse(sessionRow({ secs: 6000, left: 3000 })), flight: { number: 'XX9', airline: 'KL', airlineName: 'KLM', aircraft: 'Boeing 787-9', cabin: 'economy', seat: 'window', from: place('AMS', 52.3086, 4.7639), to: place('ZRH', 47.4647, 8.5492) } }));
const app = await launch({ folder, port: 9682 });
await app.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 810, deviceScaleFactor: 1.2, mobile: false });
await app.click('Active flight, in progress'); await until('views', () => app.run(`!!document.querySelector('.view-choice')`));
await app.run(`(() => { const s = document.querySelector('.view-choice'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'flat'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await sleep(9000); await app.shot('fl-0');
for (const [i, n] of [[1, 'Mono'], [2, 'Midnight'], [3, 'Vintage']]) { await app.run(`[...document.querySelectorAll('.map-panel .tone')].find((l) => l.innerText.trim() === '${n}').querySelector('input').click()`); await sleep(6000); await app.shot(`fl-${i}`); }
await app.run(`[...document.querySelectorAll('.map-panel .tone input')][1].click()`);
for (let i = 0; i < 9; i++) await app.run('aeroflowWorld.raiseBy(0.8)'); await sleep(8000); await app.shot('fl-4');
await app.run(`[...document.querySelectorAll('.map-panel .segmented input')][1].click()`); await sleep(7000); await app.shot('fl-5');
console.log(JSON.stringify(app.errors.slice(0, 3)).slice(0, 900)); await app.kill(); process.exit(0);
