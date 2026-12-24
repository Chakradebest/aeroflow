// film.mjs AIRLINE "Aircraft" tag total left views,.. [FROM lat lon TO lat lon]
import { launch, newFolder, sessionRow, sleep, sql, until } from '../app-driver.mjs';
import { appendFileSync } from 'node:fs';
const [airline, aircraft, tag, total = '3000', left = '1500', views = 'follow,front,side,above', route = 'AMS,52.3086,4.7639,ZRH,47.4647,8.5492', hold = '6', extra = '{}'] = process.argv.slice(2);
const [a, alat, alon, b, blat, blon] = route.split(',');
const folder = newFolder(); const first = await launch({ folder, port: 9681 }); await sleep(1200); await first.kill();
const keep = (key, value) => sql(folder, (db) => db.prepare('INSERT OR REPLACE INTO kept VALUES (?, ?)').run(key, value));
const place = (code, lat, lon) => ({ code, city: code, name: code, lat: +lat, lon: +lon });
keep('preferences', JSON.stringify({ online: true, touchSounds: false, momentSounds: false, ...JSON.parse(extra) }));
keep('session', JSON.stringify({ ...JSON.parse(sessionRow({ secs: +total, left: +left })), flight: { number: 'XX9', airline, airlineName: 'x', aircraft, cabin: 'economy', seat: 'window', from: place(a, alat, alon), to: place(b, blat, blon) } }));
const app = await launch({ folder, port: 9682 });
await app.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 810, deviceScaleFactor: 1.2, mobile: false });
await app.click('Active flight, in progress'); await until('views', () => app.run(`!!document.querySelector('.view-choice')`));
const view = (c) => app.run(`(() => { const s = document.querySelector('.view-choice'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${c}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
const list = views.split(',');
await view(list[0]); if (!['seat','walk','cockpit'].includes(list[0])) await until('craft', () => app.run('globalThis.aeroflowWorld?.state.craft'), 40000).catch(() => {});
console.log(JSON.stringify(app.errors.slice(0, 3)), JSON.stringify(await app.run('globalThis.aeroflowWorld?.state')));
await app.run(`document.head.insertAdjacentHTML('beforeend', '<style>.glass,.title-bar{opacity:0!important}</style>')`);
for (const c of list) { await view(c); await sleep(+hold * 1000); await app.shot(`${tag}-${c}`); if (process.env.POSE) console.log(c, JSON.stringify(await app.run('globalThis.aeroflowCabin?.state ?? globalThis.aeroflowWorld?.state.pose'))); }
console.log(JSON.stringify(app.errors.slice(0, 3))); await app.kill(); process.exit(0);
