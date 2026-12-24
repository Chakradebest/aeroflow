import { launch, newFolder, sessionRow, sleep, sql, until } from '../app-driver.mjs';
const folder = newFolder();
const first = await launch({ folder, port: 9561 }); await sleep(1500); await first.kill();
const keep = (key, value) => sql(folder, (db) => db.prepare('INSERT OR REPLACE INTO kept VALUES (?, ?)').run(key, value));
const place = (code, lat, lon) => ({ code, city: code, name: code, lat, lon });
keep('preferences', JSON.stringify({ online: true }));
keep('session', JSON.stringify({ ...JSON.parse(sessionRow({ secs: 3000, left: 1500 })), flight: { number: 'LH9001', airline: process.argv[2] ?? 'LH', airlineName: 'x', aircraft: process.argv[3] ?? 'Airbus A350-900', cabin: 'economy', seat: 'window', from: place('ZRH', 47.46, 8.55), to: place('NCE', 43.66, 7.22) } }));
const app = await launch({ folder, port: 9562 });
await app.click('Active flight, in progress');
for (const camera of ['follow', 'front', 'side', 'wing', 'seat', 'cockpit']) {
  await app.run(`(() => { const s = document.querySelector('.view-choice'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${camera}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  if (camera === 'follow') { await until('the aircraft', () => app.run('globalThis.aeroflowWorld?.state.craft'), 40000); await sleep(12000); }
  await sleep(6000); await app.shot('n-fly-' + camera);
}
console.log('errors', app.errors.slice(0, 6)); await app.kill(); process.exit(0);
