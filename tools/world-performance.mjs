// Measures the close-up Earth on this computer, standing over a city and turning around in it,
// and shows what the processor spends its time on. Needs a connection.
import { launch, newFolder, sleep, sql } from './app-driver.mjs';

const prefs = JSON.parse(process.argv[2] ?? '{}');
const folder = newFolder();
const first = await launch({ folder, port: 9540 });
await first.kill();
sql(folder, (db) =>
  db
    .prepare('INSERT OR REPLACE INTO kept VALUES (?, ?)')
    .run('preferences', JSON.stringify({ online: true, frameRate: 240, ...prefs })),
);
const app = await launch({ folder, port: 9541 });
await app.click('Maximize');
await app.click('Explore Earth');
await sleep(2500);
await app.click(process.argv[3] ?? 'Manhattan');
await sleep(16_000);
const measure = (work) =>
  app.run(`new Promise((done) => {
    const gaps = [];
    let last = 0;
    const from = performance.now();
    const stop = aeroflowWorld.onFrame((now) => {
      if (last) gaps.push(now - last);
      last = now;
      ${work}
      if (now - from < 4000) return;
      stop();
      gaps.sort((a, b) => a - b);
      done({ fps: Math.round(gaps.length / 4), p95: Math.round(gaps[Math.floor(gaps.length * 0.95)]) });
    });
  })`);
console.log('still  ', await measure(''));
await app.send('Profiler.enable');
await app.send('Profiler.start');
console.log('turning', await measure('aeroflowWorld.turnBy(0.35);'));
const { profile } = await app.send('Profiler.stop');
const own = new Map();
const names = new Map(profile.nodes.map((node) => [node.id, node]));
for (const [i, id] of profile.samples.entries()) {
  const { functionName, url, lineNumber } = names.get(id).callFrame;
  const name = `${functionName || '(anonymous)'} ${url.split('/').pop()}:${lineNumber + 1}`;
  own.set(name, (own.get(name) ?? 0) + profile.timeDeltas[i]);
}
const all = [...own.values()].reduce((a, b) => a + b, 0);
for (const [name, time] of [...own].sort((a, b) => b[1] - a[1]).slice(0, 14))
  console.log(`${((time / all) * 100).toFixed(1).padStart(5)} %  ${name}`);
console.log(await app.run('aeroflowWorld.card'), await app.run('JSON.stringify(aeroflowWorld.state)'));
process.exit(0);
