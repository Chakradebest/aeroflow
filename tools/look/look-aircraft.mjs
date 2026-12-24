import { launch, newFolder, sleep, until } from '../app-driver.mjs';
const app = await launch({ folder: newFolder(), port: 9555 });
const pick = (label, value) => app.run(`(() => { const s = document.querySelector('select[aria-label="${label}"]');
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event('change', { bubbles: true })); return s.value; })()`);
await app.click('Aircraft library');
await until('the list', () => app.run(`document.querySelectorAll('.library-list label').length >= 34`));
for (const [name, airline] of [['Boeing 787-9', 'KL'], ['Airbus A380-800', 'EK'], ['Airbus A220-300', 'AF']]) {
  await app.click(name); await sleep(400); await pick('Colors', airline); await sleep(2200); await app.shot('n-lib-' + airline);
}
await app.click('Cabins and seats');
await until('the cabin', () => app.run('!!globalThis.aeroflowCabin?.state.shown'), 20000);
await sleep(1500); await app.shot('n-cabin');
await app.click('Cockpit');
for (const [airline, aircraft] of [['KL', '787-9'], ['LH', 'A320neo'], ['EK', 'A380-800'], ['DL', '757-200'], ['SQ', '777-300ER'], ['KL', '737-800']]) {
  await pick('Airline', airline); await sleep(200); await pick('Aircraft', aircraft);
  await until('the cockpit', () => app.run(`globalThis.aeroflowCabin.state.shown.startsWith('cockpit')`), 20000);
  await sleep(4500); await app.shot('n-deck-' + aircraft); console.log(aircraft, await app.run('aeroflowCabin.state.shown'), await app.run('JSON.stringify(aeroflowCabin.state)').then((s) => s.slice(0, 160)));
}
console.log('errors', app.errors.slice(0, 6)); await app.kill(); process.exit(0);
