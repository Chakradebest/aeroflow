import { describe, expect, test } from 'vitest';
import { distanceKm } from '../flight/route';
import { read, readRoute } from './adsblol';
import { DEMO } from './demo';
import { EVERYTHING, estimate, modelFor, operatorOf, passes, Trails } from './logic';
import type { Contact } from './types';

const NOW = 1_798_000_000_000;
// As the service answered on 24 December 2026, shortened.
const BODY = JSON.stringify({
  now: NOW,
  ac: [
    { hex: '3c6705', flight: 'DLH401  ', r: 'D-AIXE', t: 'A359', alt_baro: 37000, gs: 556.3, track: 113.29, baro_rate: -640, squawk: '2011', lat: 52.27, lon: 3.64, seen_pos: 2 },
    { hex: '~2b1', alt_baro: 'ground', lat: 52.3, lon: 4.7 },
    { hex: 'abc123', flight: '        ', lastPosition: { lat: 50, lon: 5, seen_pos: 90 } },
    { hex: 'nopos' },
    { hex: 'wrong', lat: 'x', lon: 200 },
    { lat: 1, lon: 1 },
  ],
});

describe('reading adsb.lol', () => {
  const { contacts } = read(BODY);
  const [plane, ground, old] = contacts as [Contact, Contact, Contact];
  test('keeps what has a place, in metric units', () => {
    expect(contacts).toHaveLength(3);
    expect(plane).toMatchObject({ callsign: 'DLH401', registration: 'D-AIXE', type: 'A359', grounded: false, seenAt: NOW - 2000 });
    expect(plane.altitude).toBeCloseTo(11_277.6);
    expect(plane.speed).toBeCloseTo(1030.3, 1);
    expect(plane.climb).toBeCloseTo(-3.25, 2);
  });
  test('says nothing about what is missing', () => {
    expect(ground).toMatchObject({ grounded: true, altitude: 0, callsign: undefined, speed: undefined, type: undefined });
    expect(old).toMatchObject({ callsign: undefined, altitude: undefined, seenAt: NOW - 90_000 });
  });
  test('an answer without aircraft is no error', () => {
    expect(read('{}').contacts).toEqual([]);
  });
  test('routes count only if the service finds them plausible', () => {
    const airports = [{ iata: 'JFK', location: 'New York' }, { iata: 'FRA', location: 'Frankfurt' }];
    expect(readRoute(JSON.stringify([{ plausible: 1, _airports: airports }]))?.to).toEqual({ code: 'FRA', name: 'Frankfurt' });
    expect(readRoute(JSON.stringify([{ plausible: 0, _airports: airports }]))).toBeUndefined();
    expect(readRoute('[]')).toBeUndefined();
    expect(readRoute('')).toBeUndefined();
  });
});

describe('showing them', () => {
  const plane = read(BODY).contacts[0] as Contact;
  test('an aircraft goes on as it was, but not for long', () => {
    const later = estimate(plane, plane.seenAt + 30_000);
    expect(distanceKm(plane, later)).toBeCloseTo(1030.3 / 120, 1);
    expect(later.lon).toBeGreaterThan(plane.lon);
    expect(later.lat).toBeLessThan(plane.lat);
    expect(estimate(plane, plane.seenAt + 3_600_000)).toEqual(estimate(plane, plane.seenAt + 60_000));
  });
  test('filters', () => {
    expect(passes(plane, { ...EVERYTHING, text: 'lufthansa' })).toBe(true);
    expect(passes(plane, { ...EVERYTHING, text: 'a359' })).toBe(true);
    expect(passes(plane, { ...EVERYTHING, text: 'klm' })).toBe(false);
    expect(passes(plane, { ...EVERYTHING, highest: 9000 })).toBe(false);
    expect(passes({ ...plane, altitude: undefined }, { ...EVERYTHING, lowest: 100 })).toBe(false);
    expect(passes({ ...plane, altitude: undefined }, EVERYTHING)).toBe(true);
  });
  test('only known types get a shape', () => {
    expect(modelFor('B789')).toBe('787-9');
    expect(modelFor('C172')).toBeUndefined();
    expect(operatorOf('KLM1023')).toBe('KLM');
    expect(operatorOf('PHABC')).toBeUndefined();
  });
  test('trails grow only when something moved', () => {
    const trails = new Trails();
    const now = Date.now();
    const at = (seconds: number, lat: number) => [{ ...plane, lat, seenAt: now + seconds * 1000 }];
    trails.add(at(0, 50));
    trails.add(at(1, 50));
    trails.add(at(2, 50.1));
    expect(trails.of(plane.id)).toHaveLength(2);
  });
  test('the demonstration says that it is one', async () => {
    expect(DEMO.demo).toBe(true);
    const { contacts } = await DEMO.around(50, 5, 20_000);
    expect(contacts.length).toBeGreaterThan(100);
    expect(contacts.every(({ registration }) => registration === undefined)).toBe(true);
  });
});
