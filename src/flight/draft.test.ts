import { expect, test } from 'vitest';
import { AIRLINES } from '../data/airlines';
import type { Place } from '../ipc';
import { EMPTY, edit, flightOf, planOf, reaches } from './draft';

const place = (code: string, lat: number, lon: number): Place => ({ code, city: code, name: code, lat, lon });
const AMS = place('AMS', 52.3086, 4.7639);
const LHR = place('LHR', 51.4706, -0.4619);
const SIN = place('SIN', 1.3502, 103.994);

test('an aircraft that cannot get there is swapped for one that can', () => {
  const short = edit({ ...EMPTY, aircraft: '737-800' }, { from: AMS, to: LHR });
  expect(short.aircraft).toBe('737-800');
  const long = edit(short, { to: SIN });
  expect(reaches(long.aircraft, 10_500)).toBe(true);
});

test('choosing a type by hand is respected, even out of range', () => {
  const draft = edit(edit(EMPTY, { from: AMS, to: SIN }), { aircraft: '737-800' });
  expect(draft.aircraft).toBe('737-800');
});

test('a cabin that the aircraft lacks is replaced', () => {
  const draft = edit({ ...EMPTY, aircraft: '787-9', cabin: 'premium' }, { aircraft: '737-800' });
  expect(draft.cabin).toBe('economy');
});

test('changing the airline always leaves a flight it could offer', () => {
  for (const { code, fleet } of AIRLINES) {
    const draft = edit({ ...EMPTY, from: AMS, to: SIN, cabin: 'first' }, { airline: code });
    const entry = fleet.find(({ aircraft }) => aircraft === draft.aircraft);
    expect(entry?.cabins, code).toContain(draft.cabin);
  }
});

test('there is no flight without two different ends', () => {
  expect(flightOf(EMPTY)).toBeUndefined();
  expect(flightOf({ ...EMPTY, from: AMS, to: AMS })).toBeUndefined();
  expect(flightOf({ ...EMPTY, from: AMS, to: SIN })).toMatchObject({ aircraft: 'Boeing 787-9' });
});

test('real time follows the distance', () => {
  const plan = planOf({ ...EMPTY, from: AMS, to: SIN, realTime: true });
  expect(plan).toMatchObject({ kind: 'countdown' });
  expect(plan.kind === 'countdown' && plan.secs / 3600).toBeCloseTo(12, 0);
});
