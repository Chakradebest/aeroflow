import { beforeAll, describe, expect, test } from 'vitest';
import { AIRCRAFT, aircraftNamed, fullName } from '../data/aircraft';
import { AIRLINES } from '../data/airlines';
import { type Airport, loadAirports, searchAirports } from '../data/airports';
import { along, distanceKm, heading, realSeconds, statusAt, virtualNumber } from './route';

let airports: Airport[];
beforeAll(async () => {
  airports = await loadAirports();
});
const first = (typed: string) => searchAirports(airports, typed)[0]?.code;
const get = (code: string) => airports.find((airport) => airport.code === code) as Airport;

describe('airport search', () => {
  test('finds codes, cities and names', () => {
    expect(first('ams')).toBe('AMS');
    expect(first('EGLL')).toBe('LHR');
    expect(first('Amsterdam')).toBe('AMS');
    expect(first('heathrow')).toBe('LHR');
    expect(first('schiphol')).toBe('AMS');
    expect(first('london gatwick')).toBe('LGW');
  });
  test('ignores accents and case', () => {
    expect(first('malaga')).toBe('AGP');
    expect(first('istanbul')).toBe('IST');
    expect(first('ZÜRICH')).toBe('ZRH');
    const codes = searchAirports(airports, 'sao paulo').map(({ code }) => code);
    expect(codes).toEqual(expect.arrayContaining(['GRU', 'CGH']));
  });
  test('lists every airport of a city', () => {
    const codes = searchAirports(airports, 'new york').map(({ code }) => code);
    expect(codes).toEqual(expect.arrayContaining(['JFK', 'LGA']));
  });
  test('nothing for nonsense or nothing', () => {
    expect(searchAirports(airports, '   ')).toEqual([]);
    expect(searchAirports(airports, 'qqqqzz')).toEqual([]);
    expect(searchAirports(airports, '(.*')).toEqual([]);
  });
});

describe('library', () => {
  test('every fleet refers to known aircraft and airports', () => {
    for (const { name, fleet, hubs } of AIRLINES) {
      expect(fleet.length, name).toBeGreaterThan(0);
      for (const { aircraft, cabins } of fleet) {
        expect(aircraftNamed(aircraft), `${name}: ${aircraft}`).toBeDefined();
        expect(cabins.length, `${name}: ${aircraft}`).toBeGreaterThan(0);
      }
      for (const hub of hubs) expect(get(hub), `${name}: ${hub}`).toBeDefined();
    }
  });
  test('nothing is listed twice, and nothing goes unused', () => {
    expect(new Set(AIRLINES.map(({ code }) => code)).size).toBe(AIRLINES.length);
    const flown = new Set(AIRLINES.flatMap(({ fleet }) => fleet.map(({ aircraft }) => aircraft)));
    expect(AIRCRAFT.filter(({ id }) => !flown.has(id)).map(({ id }) => id)).toEqual([]);
  });
  test('names read well', () => {
    expect(AIRCRAFT.map(fullName)).toEqual(expect.arrayContaining(['Boeing 787-9', 'ATR 72-600']));
  });
});

describe('route', () => {
  test('follows the great circle', () => {
    expect(distanceKm(get('AMS'), get('JFK'))).toBeCloseTo(5850, -1.5);
    expect(distanceKm(get('SIN'), get('JFK'))).toBeCloseTo(15340, -2);
    // From Amsterdam to New York you leave toward the northwest.
    expect(heading(get('AMS'), get('JFK'))).toBeCloseTo(294, -1);
    const middle = along(get('AMS'), get('JFK'), 0.5);
    expect(middle.lat).toBeGreaterThan(52);
  });
  test('crosses the date line the short way', () => {
    const { lon } = along({ lat: 0, lon: 170 }, { lat: 0, lon: -170 }, 0.75);
    expect(lon).toBeCloseTo(-175, 5);
  });
  test('goes through its stages and is on the ground at both ends', () => {
    const flight = { from: get('AMS'), to: get('JFK'), aircraft: 'Boeing 787-9' };
    const stages = [0, 0.02, 0.5, 0.98, 1].map((share) => statusAt(flight, share).stage);
    expect(stages).toEqual(['departure', 'climb', 'cruise', 'descent', 'arrival']);
    expect(statusAt(flight, 0).altitude).toBe(0);
    expect(statusAt(flight, 0.5).altitude).toBe(11_000);
    expect(statusAt(flight, 1)).toMatchObject({ altitude: 0, leftKm: 0 });
    expect(statusAt(flight, 7).leftKm).toBe(0);
  });
  test('real time stays within what a session allows', () => {
    expect(realSeconds(5850, 903) / 3600).toBeCloseTo(7, 0);
    expect(realSeconds(20_000, 510)).toBe(18 * 3600);
  });
  test('a route keeps its number', () => {
    expect(virtualNumber('KL', 'AMS', 'JFK')).toMatch(/^KL9\d{3}$/);
    expect(virtualNumber('KL', 'AMS', 'JFK')).toBe(virtualNumber('KL', 'AMS', 'JFK'));
    expect(virtualNumber('KL', 'AMS', 'JFK')).not.toBe(virtualNumber('KL', 'JFK', 'AMS'));
  });
});
