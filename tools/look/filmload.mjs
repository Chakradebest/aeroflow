import { launch, newFolder, sessionRow, sleep, sql, until } from '../app-driver.mjs';
const folder = newFolder(); const first = await launch({ folder, port: 9681 }); await sleep(1200); await first.kill();
const keep = (key, value) => sql(folder, (db) => db.prepare('INSERT OR REPLACE INTO kept VALUES (?, ?)').run(key, value));
const place = (code, lat, lon) => ({ code, city: code, name: code, lat, lon });
keep('preferences', JSON.stringify({ online: true, touchSounds: false, momentSounds: false, crew: false }));
keep('session', JSON.stringify({ ...JSON.parse(sessionRow({ secs: 6000, left: 3000 })), flight: { number: 'XX9', airline: 'AF', airlineName: 'x', aircraft: 'Airbus A350-900', cabin: 'economy', seat: 'window', from: place('CDG', 49.0097, 2.5479), to: place('NCE', 43.6584, 7.2159) } }));
const app = await launch({ folder, port: 9682 });
await app.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 810, deviceScaleFactor: 1.2, mobile: false });
await app.click('Active flight, in progress'); await until('views', () => app.run(`!!document.querySelector('.view-choice')`));
await app.run(`(() => { const s = document.querySelector('.view-choice'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'film'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await until('craft', () => app.run('globalThis.aeroflowWorld?.state.craft'), 40000); const t0 = Date.now(); let out = [], shot = -1;
while (Date.now() - t0 < 105000) { const s = await app.run('({ w: aeroflowWorld.state.waiting, c: aeroflowWorld.craft?.cut })'); const t = Math.round((Date.now() - t0) / 1000); if (s.c !== shot) { shot = s.c; out.push(`\n${t}s shot ${shot}:`); setTimeout(() => app.shot(`fm-${s.c}`), 2500); } out.push(s.w); await sleep(1000); }
console.log(out.join(' ')); console.log(JSON.stringify(app.errors.slice(0, 2))); await app.kill(); process.exit(0);
