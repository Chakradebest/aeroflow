// int.mjs tag "AL|Aircraft|cabin|seat|view;..." -> pictures from inside
import { launch, newFolder, sessionRow, sleep, sql, until } from '../app-driver.mjs';
const [tag, list] = [process.argv[2], process.argv[3].split(';').map((x) => x.split('|'))];
const folder = newFolder(); const first = await launch({ folder, port: 9671 }); await sleep(1200); await first.kill();
const keep = (key, value) => sql(folder, (db) => db.prepare('INSERT OR REPLACE INTO kept VALUES (?, ?)').run(key, JSON.stringify(value)));
const place = (code, lat, lon) => ({ code, city: code, name: code, lat, lon });
keep('preferences', { online: true, touchSounds: false, momentSounds: false, crew: false, daytime: process.argv[4] ?? 'day', sidebarOpen: false });
for (const [i, [airline, aircraft, cabin, seat, view, yaw]] of list.entries()) {
  keep('session', { ...JSON.parse(sessionRow({ secs: 6000, left: 3000 })), flight: { number: 'XX9', airline, airlineName: 'x', aircraft, cabin, seat, from: place('AMS', 52.3086, 4.7639), to: place('ZRH', 47.4647, 8.5492) } });
  const app = await launch({ folder, port: 9672 + i });
  await app.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 810, deviceScaleFactor: 1.33, mobile: false });
  await app.click('Active flight, in progress'); await until('views', () => app.run(`!!document.querySelector('.view-choice')`));
  await app.run(`document.head.insertAdjacentHTML('beforeend','<style>.glass,.title-bar,.world-credits,.in-flight h1{opacity:0!important}</style>')`);
  await app.run(`(() => { const s = document.querySelector('select[aria-label="Camera"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${view}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(9000);
  if (yaw) { await app.run(`aeroflowCabin.goal.yaw = ${yaw}`); await sleep(1500); }
  await app.shot(`${tag}-${i}`);
  if (app.errors.length) console.log(aircraft, app.errors[0].slice(0, 200)); await app.kill(); await sleep(400);
}
process.exit(0);
