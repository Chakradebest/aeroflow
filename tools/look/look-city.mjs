import { launch, newFolder, sleep, sql, until } from '../app-driver.mjs';
const folder = newFolder(); const first = await launch({ folder, port: 9651 }); await sleep(1500); await first.kill();
sql(folder, (db) => db.prepare('INSERT OR REPLACE INTO kept VALUES (?, ?)').run('preferences', JSON.stringify({ online: true })));
const app = await launch({ folder, port: 9652 });
await app.send('Emulation.setDeviceMetricsOverride', { width: 1360, height: 860, deviceScaleFactor: 1.25, mobile: false });
await app.click('Explore Earth'); await until('world', () => app.run('!!globalThis.aeroflowWorld')); await sleep(4000);
for (const name of (process.argv[2] ?? 'Manhattan,Amsterdam,Shibuya,Barcelona').split(',')) { await app.click(name); await sleep(4500); const t = Date.now(); await until(name, () => app.run('aeroflowWorld.state.loaded'), 40000).catch(() => {}); console.log(name, Date.now() - t); await sleep(5000); await app.shot('b-' + name); }
console.log(await app.run(`new Promise((d) => { aeroflowWorld.scene.requestRenderMode = false; let n = 0; const s = performance.now(); const f = () => { n++; aeroflowWorld.turnBy(0.3); performance.now() - s < 4000 ? requestAnimationFrame(f) : d(Math.round(n / 4)); }; requestAnimationFrame(f); })`), 'fps turning');
console.log(app.errors.slice(0, 3)); await app.kill(); process.exit(0);
