import { launch, newFolder, sleep, until } from '../app-driver.mjs';
const tag = process.argv[2] ?? 'y'; const only = process.argv[3]?.split(',');
const app = await launch({ folder: newFolder(), port: 9671 });
await app.send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 620, deviceScaleFactor: 1.2, mobile: false });
await app.click('Aircraft library'); await until('list', () => app.run(`document.querySelectorAll('.library-list label').length >= 34`));
await app.run(`document.head.insertAdjacentHTML('beforeend', '<style>.glass,.title-bar{opacity:0!important}.backdrop{filter:brightness(0) invert(.55)}</style>')`);
const names = await app.run(`[...document.querySelectorAll('.library-list label')].map((l) => l.innerText.trim())`);
await sleep(500); await app.run(`(()=>{const c=document.querySelector('canvas.hangar');for(let i=0;i<7;i++)c.dispatchEvent(new WheelEvent('wheel',{deltaY:-1,bubbles:true}))})()`);
const turn = (dx, dy) => app.run(`document.querySelector('canvas.hangar').dispatchEvent(new PointerEvent('pointermove', { bubbles: true, buttons: 1, movementX: ${dx}, movementY: ${dy} }))`);
const list = names.filter((n) => !only || only.some((o) => n.includes(o))); console.log(JSON.stringify(list));
for (const [i, name] of list.entries()) {
  await app.run(`[...document.querySelectorAll('.library-list label')].find((l) => l.innerText.trim() === ${JSON.stringify(name)}).click()`); await sleep(1300);
  await app.shot(`${tag}-${i}-a`); await turn(Math.round(2.3 / 0.006), 0); await sleep(900); await app.shot(`${tag}-${i}-b`); await turn(-Math.round(2.3 / 0.006), 0); await sleep(500);
}
console.log(app.errors.slice(0, 3)); await app.kill(); process.exit(0);
