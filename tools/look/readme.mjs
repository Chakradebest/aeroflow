import { launch, newFolder, sessionRow, sleep, sql, until } from '../app-driver.mjs';
const place = (code, lat, lon) => ({ code, city: code, name: code, lat, lon });
const fps = (app) => app.run(`new Promise((d) => { let n = 0; const s = performance.now(); const f = () => { n++; performance.now() - s < 4000 ? requestAnimationFrame(f) : d(Math.round(n / 4)); }; requestAnimationFrame(f); })`);
async function fly(name, flight, cameras, port) {
  const folder = newFolder(); const first = await launch({ folder, port }); await sleep(1200); await first.kill();
  const keep = (key, value) => sql(folder, (db) => db.prepare('INSERT OR REPLACE INTO kept VALUES (?, ?)').run(key, value));
  keep('preferences', JSON.stringify({ online: true, frameRate: 60 }));
  keep('session', JSON.stringify({ ...JSON.parse(sessionRow({ secs: 3000, left: 1500 })), flight: { airlineName: 'KLM', cabin: 'economy', seat: 'window', from: place('ZRH', 47.46, 8.55), to: place('NCE', 43.66, 7.22), ...flight } }));
  const app = await launch({ folder, port: port + 1 });
  await app.click('Active flight, in progress');
  const look = (camera) => app.run(`(() => { const s = document.querySelector('.view-choice'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${camera}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await until('the choice of views', () => app.run(`document.querySelector('.view-choice') !== null`)); await look('follow');
  await until('the aircraft', () => app.run('globalThis.aeroflowWorld?.state.craft'), 40000); await sleep(14000);
  for (const camera of cameras) {
    await app.run(`(() => { const s = document.querySelector('.view-choice'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${camera}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(9000); console.log(name, camera, await fps(app), 'fps'); await app.shot(`r-${name}-${camera}`);
  }
  console.log(app.errors.slice(0, 3)); await app.kill();
}
await fly('kl', { number: 'KL1905', airline: 'KL', aircraft: 'Boeing 787-9', seatNumber: '27A' }, ['front', 'seat', 'cockpit'], 9571);
await fly('lh', { number: 'LH1055', airline: 'LH', airlineName: 'Lufthansa', aircraft: 'Airbus A350-900', seatNumber: '27A' }, ['side', 'cockpit'], 9575);
process.exit(0);
