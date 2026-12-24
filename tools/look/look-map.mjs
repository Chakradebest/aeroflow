import { launch, newFolder, sessionRow, sleep, sql, until } from '../app-driver.mjs';
const folder = newFolder(); const first = await launch({ folder, port: 9631 }); await sleep(1500); await first.kill();
const keep = (key, value) => sql(folder, (db) => db.prepare('INSERT OR REPLACE INTO kept VALUES (?, ?)').run(key, value));
const place = (code, city, lat, lon) => ({ code, city, name: city, lat, lon });
keep('preferences', JSON.stringify({ online: true, touchSounds: false, momentSounds: false }));
keep('session', JSON.stringify({ ...JSON.parse(sessionRow({ secs: 3000, left: 1500 })), flight: { number: 'KL9001', airline: 'KL', airlineName: 'KLM', aircraft: 'Boeing 787-9', cabin: 'economy', seat: 'window', from: place('ZRH', 'Zurich', 47.46, 8.55), to: place('NCE', 'Nice', 43.66, 7.22) } }));
const app = await launch({ folder, port: 9632 });
await app.send('Emulation.setDeviceMetricsOverride', { width: 1360, height: 860, deviceScaleFactor: 1.25, mobile: false });
await app.click('Active flight, in progress');
const view = (camera) => app.run(`(() => { const s = document.querySelector('.view-choice'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${camera}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await until('views', () => app.run(`!!document.querySelector('.view-choice')`));
const wait = async (name) => { const t = Date.now(); await sleep(400); await until(name, () => app.run('globalThis.aeroflowWorld?.state.loaded && aeroflowWorld.state.craft'), 60000).catch((e) => console.log(e.message)); console.log(name, Date.now() - t, 'ms'); };
await view("flat"); await sleep(6000); console.log(app.errors.map((e) => e.slice(0, 900)).slice(0, 2).join("\n---\n")); if (app.errors.length) process.exit(1); await wait('flat'); await sleep(2500); await app.shot('m-flat');
await app.click('Map'); await sleep(900); await app.shot('m-panel');
for (const tone of ['Mono', 'Midnight', 'Vintage']) { await app.click(tone); await wait(tone); await sleep(1200); await app.shot('m-' + tone); }
await app.click('Vivid'); await app.key('Escape', 'Escape');
for (const camera of ['follow', 'side', 'front', 'wing']) { await view(camera); await wait(camera); await sleep(4000); await app.shot('m-' + camera); }
console.log(app.errors.slice(0, 5)); await app.kill(); process.exit(0);
