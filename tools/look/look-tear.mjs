import { launch, newFolder, sleep, until } from '../app-driver.mjs';
const app = await launch({ folder: newFolder(), port: 9641 });
await app.send('Emulation.setDeviceMetricsOverride', { width: 1360, height: 860, deviceScaleFactor: 1.25, mobile: false });
await app.click('Create flight'); await sleep(900);
const fill = async (i, code) => { await app.run(`document.querySelectorAll('.airport-box input')[${i}].focus()`); await app.type(code); await sleep(500); await app.key('Enter', 'Enter'); await sleep(400); };
await fill(0, 'AMS'); await fill(1, 'JFK'); await app.click('Get boarding pass'); await sleep(1500); await app.shot('t-pass');
const box = await app.run(`(() => { const r = document.querySelector('.pass-stub').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height * 0.8 }; })()`);
const mouse = (type, x, y) => app.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
await mouse('mousePressed', box.x, box.y); for (let i = 1; i <= 12; i++) { await mouse('mouseMoved', box.x + i * 9, box.y + i * 2); await sleep(16); }
await sleep(200); await app.shot('t-half'); for (let i = 13; i <= 30; i++) { await mouse('mouseMoved', box.x + i * 9, box.y + i * 2); await sleep(16); }
await sleep(150); await app.shot('t-loose'); await mouse('mouseReleased', box.x + 270, box.y + 60);
await until('flight', async () => (await app.text()).includes('Pause'), 8000); console.log('in the air'); await sleep(1500);
await app.run(`(()=>{})()`); await app.click('Settings'); await app.click('Earth'); await sleep(500); await app.click('Mono'); await sleep(900); await app.click('Home'); await sleep(2500); await app.shot('t-mono');
console.log(app.errors.slice(0, 4)); await app.kill(); process.exit(0);
