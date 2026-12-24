// Every type in flight, with an airline that flies it, from three sides. Saves small pictures.
import { launch, newFolder, sessionRow, sleep, sql, until } from '../app-driver.mjs';
const LIST = [['DL','Boeing 717-200'],['KL','Boeing 737-700'],['BY','Boeing 737-800'],['DL','Boeing 737-900ER'],['XC','Boeing 737 MAX 8'],['CD','Boeing 737 MAX 9'],['LH','Boeing 747-400'],['LH','Boeing 747-8I'],['DL','Boeing 757-200'],['DL','Boeing 757-300'],['DL','Boeing 767-300ER'],['DL','Boeing 767-400ER'],['AA','Boeing 777-200ER'],['EK','Boeing 777-200LR'],['SQ','Boeing 777-300ER'],['AI','Boeing 787-8'],['AA','Boeing 787-9'],['SQ','Boeing 787-10'],['DL','Airbus A220-100'],['AF','Airbus A220-300'],['AF','Airbus A318-100'],['LH','Airbus A319-100'],['6E','Airbus A320-200'],['AI','Airbus A320neo'],['AA','Airbus A321-200'],['KL','Airbus A321neo'],['AF','Airbus A330-200'],['KL','Airbus A330-300'],['DL','Airbus A330-900'],['LH','Airbus A340-300'],['EK','Airbus A350-900'],['AI','Airbus A350-1000'],['LH','Airbus A380-800'],['6E','ATR 72-600']];
if (process.env.LIVERY) LIST.splice(0, 99, ['KL','Boeing 787-9'],['AF','Airbus A350-900'],['DL','Airbus A350-900'],['AI','Airbus A350-900'],['SQ','Airbus A350-900'],['EK','Boeing 777-300ER'],['AA','Boeing 737 MAX 8'],['LH','Airbus A350-900'],['XC','Boeing 737-800'],['CD','Boeing 737 MAX 9'],['OR','Boeing 787-8'],['6E','Airbus A321neo'],['BY','Boeing 737-800']);
const only = process.argv[2]?.split(',').map(Number); const views = (process.argv[3] ?? 'front,rear,below').split(',');
const place = (code, lat, lon) => ({ code, city: code, name: code, lat, lon });
const folder = newFolder(); const first = await launch({ folder, port: 9681 }); await sleep(1200); await first.kill();
const keep = (key, value) => sql(folder, (db) => db.prepare('INSERT OR REPLACE INTO kept VALUES (?, ?)').run(key, value));
keep('preferences', JSON.stringify({ online: true, touchSounds: false, momentSounds: false, crew: false }));
for (const [i, [airline, aircraft]] of LIST.entries()) {
  if (only && !only.includes(i)) continue;
  keep('session', JSON.stringify({ ...JSON.parse(sessionRow({ secs: 6000, left: 3000 })), flight: { number: 'XX9', airline, airlineName: 'x', aircraft, cabin: 'economy', seat: 'window', from: place('AMS', 52.3086, 4.7639), to: place('ZRH', 47.4647, 8.5492) } }));
  const app = await launch({ folder, port: 9682 });
  await app.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await app.click('Active flight, in progress'); await until('views', () => app.run(`!!document.querySelector('.view-choice')`));
  const view = (c) => app.run(`(() => { const s = document.querySelector('.view-choice'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${c}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await view(views[0]); await until('craft', () => app.run('globalThis.aeroflowWorld?.state.craft'), 40000).catch(() => console.log('NO CRAFT', aircraft));
  await app.run(`document.head.insertAdjacentHTML('beforeend', '<style>.glass,.title-bar,.world-credits{opacity:0!important}</style>')`);
  for (const c of views) { await view(c); await sleep(2600); await app.shot(`${process.env.LIVERY ?? 'all'}-${i}-${c}`); }
  if (app.errors.length) console.log(aircraft, app.errors[0].slice(0, 200)); await app.kill();
}
process.exit(0);
