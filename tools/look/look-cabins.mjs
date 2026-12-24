import { launch, newFolder, sleep, until } from '../app-driver.mjs';
const app = await launch({ folder: newFolder(), port: 9591 });
const pick = (label, value) => app.run(`(() => { const s = document.querySelector('select[aria-label="${label}"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await app.click('Cabins and seats');
await until('the cabin', () => app.run('!!globalThis.aeroflowCabin?.state.shown'), 20000);
await app.click('Walk');
for (const [airline, aircraft, walk] of [['KL', '787-9', 3500], ['DL', 'A321neo', 6000], ['LH', '747-8I', 0], ['6E', 'ATR 72-600', 2500], ['AF', '777-300ER', 9000], ['SQ', 'A350-900', 14000]]) {
  await pick('Airline', airline); await sleep(200); await pick('Aircraft', aircraft); await sleep(3500);
  await app.run(`dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }))`); await sleep(walk); await app.run(`dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }))`); await sleep(1500);
  await app.shot('c-' + airline);
}
console.log(app.errors.slice(0, 3)); await app.kill(); process.exit(0);
