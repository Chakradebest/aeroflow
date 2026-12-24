// Measures how smoothly the Earth and the glass are drawn, on this computer.
import { launch, newFolder, sleep, sql } from './app-driver.mjs';

// For example: node tools/performance.mjs --force_high_performance_gpu
const args = process.argv.slice(2).join(' ');

const cases = [
  { name: 'High, 30 fps, liquid (default)', prefs: {} },
  { name: 'High, 60 fps, liquid', prefs: { frameRate: 60 } },
  { name: 'High, 60 fps, frosted', prefs: { frameRate: 60, surface: 'frosted' } },
  { name: 'High, 60 fps, solid', prefs: { frameRate: 60, surface: 'solid' } },
  { name: 'Ultra, 60 fps, liquid', prefs: { earthQuality: 'ultra', frameRate: 60 } },
  { name: 'Low, 30 fps, solid', prefs: { earthQuality: 'low', surface: 'solid' } },
];
// One at a time: they would compete for the graphics card.
for (const [index, { name, prefs }] of cases.entries()) {
  const folder = newFolder();
  const port = 9500 + index * 2;
  const first = await launch({ folder, port });
  await first.kill();
  sql(folder, (db) =>
    db.prepare('INSERT OR REPLACE INTO kept VALUES (?, ?)').run('preferences', JSON.stringify(prefs)),
  );
  const app = await launch({ folder, port: port + 1, args });
  await app.click('Maximize');
  await sleep(3500);
  const found = await app.run(`new Promise((done) => {
    const gaps = [];
    let last = performance.now();
    const end = last + 5000;
    const step = (now) => {
      gaps.push(now - last);
      last = now;
      if (now < end) return requestAnimationFrame(step);
      gaps.sort((a, b) => a - b);
      const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' });
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      done({
        size: innerWidth + '×' + innerHeight + ' at ' + devicePixelRatio,
        fps: Math.round(gaps.length / 5),
        p99: gaps[Math.floor(gaps.length * 0.99)].toFixed(1) + ' ms',
        slowest: gaps.at(-1).toFixed(1) + ' ms',
        memory: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6) + ' MB of JS',
        card: gl.getParameter(info.UNMASKED_RENDERER_WEBGL),
      });
    };
    requestAnimationFrame(step);
  })`);
  console.log(name, found);
  await app.kill();
}
process.exit(0);
