// liv2.mjs tag "AL|Aircraft;AL|Aircraft" shots  -> pictures of liveries by day
import { launch, newFolder, sessionRow, sleep, sql, until } from '../app-driver.mjs';
const [tag, list, shots] = [process.argv[2], process.argv[3].split(';').map((x) => x.split('|')), (process.argv[4] ?? 'side').split(',')];
const folder = newFolder(); const first = await launch({ folder, port: 9681 }); await sleep(1200); await first.kill();
const keep = (key, value) => sql(folder, (db) => db.prepare('INSERT OR REPLACE INTO kept VALUES (?, ?)').run(key, JSON.stringify(value)));
const place = (code, lat, lon) => ({ code, city: code, name: code, lat, lon });
keep('preferences', { online: true, touchSounds: false, momentSounds: false, crew: false, daytime: 'day' });
for (const [i, [airline, aircraft]] of list.entries()) {
  keep('session', { ...JSON.parse(sessionRow({ secs: 6000, left: 3000 })), flight: { number: 'XX9', airline, airlineName: 'x', aircraft, cabin: 'economy', seat: 'window', from: place('AMS', 52.3086, 4.7639), to: place('ZRH', 47.4647, 8.5492) } });
  const app = await launch({ folder, port: 9690 + i });
  await app.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 810, deviceScaleFactor: 1.33, mobile: false });
  await app.click('Active flight, in progress'); await until('views', () => app.run(`!!document.querySelector('.view-choice')`));
  await app.run(`document.head.insertAdjacentHTML('beforeend','<style>.sidebar,.window,.flight-bar,.flight-card,h1,.titlebar{opacity:0!important}</style>')`);
  for (const v of shots) { await app.run(`(() => { const s = document.querySelector('select[aria-label="Camera"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${v}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(v === shots[0] ? 12000 : 7000); await app.shot(`${tag}-${i}-${v}`); }
  if (app.errors.length) console.log(aircraft, app.errors[0].slice(0, 200)); await app.kill(); await sleep(500);
}
process.exit(0);
