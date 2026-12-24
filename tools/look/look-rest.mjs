import { launch, newFolder, sessionRow, sleep, sql, until } from '../app-driver.mjs';
const place = (code, city, lat, lon) => ({ code, city, name: city, lat, lon });
const fps = (app) => app.run(`new Promise((d) => { let n = 0; const s = performance.now(); const f = () => { n++; performance.now() - s < 3000 ? requestAnimationFrame(f) : d(Math.round(n / 3)); }; requestAnimationFrame(f); })`);
const { fillLog } = await import('./fill.mjs');
const folder = newFolder(); const first = await launch({ folder, port: 9661 }); await sleep(1200); await first.kill(); fillLog(folder);
const keep = (key, value) => sql(folder, (db) => db.prepare('INSERT OR REPLACE INTO kept VALUES (?, ?)').run(key, JSON.stringify(value)));
const shots = async (preferences, name, work, port) => { keep('preferences', { touchSounds: false, momentSounds: false, ...preferences }); const app = await launch({ folder, port }); await app.send('Emulation.setDeviceMetricsOverride', { width: 1360, height: 860, deviceScaleFactor: 1.25, mobile: false }); await sleep(5000); await work(app); if (app.errors.length) console.log(name, app.errors.slice(0, 2)); await app.kill(); };
await shots({ theme: 'duckPond', customLight: true }, 'duck', async (app) => { await app.shot('z-duck'); await app.click('Create flight'); await sleep(1500); await app.shot('z-duck2'); console.log('home', await fps(app)); }, 9662);
await shots({ theme: 'arcade', earthColor: 'midnight' }, 'arcade', async (app) => { await app.shot('z-arcade'); await app.click('Achievements'); await sleep(1500); await app.shot('z-club'); }, 9663);
await shots({ theme: 'darkGlass', earthColor: 'mono' }, 'mono', async (app) => { await app.shot('z-mono'); }, 9664);
keep('session', { ...JSON.parse(sessionRow({ secs: 3000, left: 1500 })), flight: { number: 'EK9001', airline: 'EK', airlineName: 'Emirates', aircraft: 'Airbus A380-800', cabin: 'economy', seat: 'window', seatNumber: '50K', from: place('NRT', 'Tokyo', 35.76, 140.38), to: place('ICN', 'Seoul', 37.46, 126.44) } });
await shots({ online: true, mapMode: 'satellite', frameRate: 120 }, 'night', async (app) => {
  await app.click('Active flight, in progress'); const view = (c) => app.run(`(() => { const s = document.querySelector('.view-choice'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${c}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await until('views', () => app.run(`!!document.querySelector('.view-choice')`));
  for (const c of ['follow', 'seat', 'cockpit', 'flat']) { await view(c); await sleep(9000); console.log(c, await fps(app), 'fps'); await app.shot('z-' + c); }
}, 9665);
process.exit(0);
