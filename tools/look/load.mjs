import { launch, newFolder, sessionRow, sleep, sql, until } from '../app-driver.mjs';
const folder = newFolder(); const first = await launch({ folder, port: 9681 }); await sleep(1200); await first.kill();
const keep = (key, value) => sql(folder, (db) => db.prepare('INSERT OR REPLACE INTO kept VALUES (?, ?)').run(key, value));
const place = (code, lat, lon) => ({ code, city: code, name: code, lat, lon });
keep('preferences', JSON.stringify({ online: true, touchSounds: false, momentSounds: false }));
for (const [name, a, b, left] of [['Paris-Palma cruise', ['CDG', 49.0097, 2.5479], ['PMI', 39.5517, 2.7388], 3000], ['Delhi-Dubai cruise', ['DEL', 28.57, 77.1], ['DXB', 25.25, 55.36], 3000], ['Nice landing', ['CDG', 49.0097, 2.5479], ['NCE', 43.6584, 7.2159], 150]]) {
  keep('session', JSON.stringify({ ...JSON.parse(sessionRow({ secs: 6000, left })), flight: { number: 'XX9', airline: 'AF', airlineName: 'x', aircraft: 'Airbus A350-900', cabin: 'economy', seat: 'window', from: place(...a), to: place(...b) } }));
  const app = await launch({ folder, port: 9682 });
  await app.click('Active flight, in progress'); await until('views', () => app.run(`!!document.querySelector('.view-choice')`));
  await app.run(`(() => { const s = document.querySelector('.view-choice'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'wide'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await until('craft', () => app.run('globalThis.aeroflowWorld?.state.craft'), 40000);
  const from = Date.now(); const seen = [];
  while (Date.now() - from < 22000) { seen.push([Math.round((Date.now() - from) / 100) / 10, await app.run('aeroflowWorld.state.waiting')]); await sleep(900); }
  console.log(name, seen.map(([t, w]) => `${t}s:${w}`).join(' ')); await app.kill();
}
process.exit(0);
