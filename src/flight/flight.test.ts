import { beforeAll, describe, expect, test } from 'vitest';
import { AIRCRAFT, aircraftNamed, fullName } from '../data/aircraft';
import { AIRLINES } from '../data/airlines';
import { type Airport, loadAirports, searchAirports } from '../data/airports';
import { layoutOf } from '../cabin/layout';
import { seatFacts, sunAt } from '../cabin/seat-facts';
import { attitudeAt } from './attitude';
import { departuresFor } from './departures';
import { airlineOf } from './draft';
import { Path, stripFor, type Strip } from './path';
import { along, distanceKm, heading, realSeconds, statusAt, travelled, virtualNumber } from './route';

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

describe('attitude', () => {
  const ams = { code: 'AMS', city: 'Amsterdam', name: 'Schiphol', lat: 52.3086, lon: 4.7639 };
  const jfk = { code: 'JFK', city: 'New York', name: 'JFK', lat: 40.6394, lon: -73.7793 };
  const flight = (aircraft: string) => ({ from: ams, to: jfk, aircraft });
  const km = distanceKm(ams, jfk);
  const types = ['Airbus A320neo', 'Boeing 737-800', 'Airbus A350-1000', 'Airbus A380-800', 'Boeing 787-9', 'ATR 72-600'];

  test('it is level on the ground, nearly level in cruise, and never keeps its nose up', () => {
    for (const type of types) {
      expect(Math.abs(attitudeAt(flight(type), 0.2).pitch)).toBeLessThan(1);
      const cruise = attitudeAt(flight(type), km / 2);
      expect(cruise.path).toBeCloseTo(0, 1);
      expect(cruise.pitch).toBeGreaterThanOrEqual(0);
      expect(cruise.pitch).toBeLessThanOrEqual(2.5);
      // Early descent: down goes the path, and the nose is about level or a little below.
      const descent = attitudeAt(flight(type), km - 70);
      expect(descent.path).toBeLessThan(-2.5);
      expect(Math.abs(descent.pitch)).toBeLessThan(3.2);
    }
  });
  test('it rotates, climbs ever flatter, flares, and lowers its nose', () => {
    for (const type of types) {
      const at = (flown: number) => attitudeAt(flight(type), flown);
      const lift = type.startsWith('ATR') ? 1.1 : 2.1;
      const first = at(lift + 0.6);
      expect(first.pitch).toBeGreaterThan(6);
      expect(first.pitch).toBeLessThan(16);
      expect(first.pitch).toBeGreaterThan(first.path);
      expect(at(lift + 60).pitch).toBeLessThan(first.pitch);
      const landing = type.startsWith('ATR') ? 0.9 : 1.7;
      const final = at(km - landing - 5);
      expect(final.path).toBeCloseTo(-3, 0);
      expect(final.pitch).toBeGreaterThan(-1.5);
      expect(at(km - landing - 0.05).pitch).toBeGreaterThan(final.pitch + 1);
      expect(Math.abs(at(km - 0.2).pitch)).toBeLessThan(1);
    }
  });
  test('nothing jumps on the way', () => {
    let before = attitudeAt(flight('Airbus A350-1000'), 0).pitch;
    for (let flown = 0; flown < km; flown += flown < 20 || flown > km - 20 ? 0.02 : 1) {
      const { pitch } = attitudeAt(flight('Airbus A350-1000'), flown);
      expect(Math.abs(pitch - before)).toBeLessThan(2);
      before = pitch;
    }
  });
  test('take-off and landing take their time, and the way is flown once', () => {
    for (const secs of [1500, 3000, 27_000]) {
      expect(travelled(0, secs, km)).toBe(0);
      expect(travelled(1, secs, km)).toBeCloseTo(1, 9);
      // Still on the runway after half a minute.
      expect(travelled(30 / secs, secs, km) * km).toBeLessThan(1.2);
      let before = 0;
      for (let share = 0; share <= 1; share += 0.002) {
        const now = travelled(share, secs, km);
        expect(now).toBeGreaterThanOrEqual(before);
        before = now;
      }
    }
  });
});

describe('the way over the ground', () => {
  const ams = { code: 'AMS', city: 'Amsterdam', name: 'Schiphol', lat: 52.3086, lon: 4.7639 };
  const jfk = { code: 'JFK', city: 'New York', name: 'JFK', lat: 40.6394, lon: -73.7793 };
  const flight = { from: ams, to: jfk, aircraft: 'Boeing 787-9' };
  // The ends of 18L/36R and 04L/22R, roughly.
  const starts: Strip[] = [[{ lon: 4.7799, lat: 52.3213 }, { lon: 4.7774, lat: 52.2908 }], [{ lon: 4.7, lat: 52.3 }, { lon: 4.705, lat: 52.3 }]];
  const ends: Strip[] = [[{ lon: -73.7857, lat: 40.622 }, { lon: -73.7634, lat: 40.6505 }]];
  const km = distanceKm(ams, jfk);
  const path = new Path(flight, stripFor(starts, heading(ams, jfk)), stripFor(ends, 230));

  test('it uses the runway, turned toward the course', () => {
    expect(path.at(1).heading > 350 || path.at(1).heading < 5).toBe(true);
    expect(path.at(1).lon).toBeCloseTo(4.779, 2);
    expect(path.at(km - 0.5).heading).toBeCloseTo(211, -1);
    expect(path.at(km - 0.5).lat).toBeGreaterThan(40.62);
    expect(path.at(km - 0.5).lat).toBeLessThan(40.6505);
  });
  test('it moves on without jumps, and banks gently', () => {
    let before = path.at(0);
    for (let flown = 0.1; flown < km; flown += flown < 80 || flown > km - 80 ? 0.1 : 10) {
      const now = path.at(flown);
      const step = distanceKm(before, now);
      if (flown < 80 || flown > km - 69) expect(step).toBeLessThan(0.3);
      expect(Math.abs(now.bank)).toBeLessThanOrEqual(25);
      if (flown < 80) expect(Math.abs(now.bank - before.bank)).toBeLessThan(3);
      before = now;
    }
    expect(path.at(2).bank).toBeCloseTo(0, 5);
  });
});

describe('time first', () => {
  test('flights take about as long as was asked, and lead to different countries', () => {
    const airline = airlineOf('KL');
    for (const minutes of [60, 90, 180, 480]) {
      const found = departuresFor(airports, get('AMS'), minutes * 60, airline);
      expect(found.length).toBeGreaterThan(2);
      for (const one of found) expect(Math.abs(one.secs - minutes * 60)).toBeLessThanOrEqual(Math.max(300, minutes * 60 * 0.08));
      expect(new Set(found.map(({ airport }) => airport.country)).size).toBeGreaterThan(1);
      expect(new Set(found.map(({ airport }) => airport.city)).size).toBe(found.length);
    }
  });
  test('what a seat is like follows from the aircraft and the sun', () => {
    // Around noon in Amsterdam the sun stands in the south, and New York lies to the west: on the left.
    const noon = Date.UTC(2026, 5, 21, 11, 40);
    expect(sunAt(new Date(noon), 52.3, 4.8).direction).toBeCloseTo(180, -1);
    const layout = layoutOf('KL', 'Boeing 787-9');
    const seats = layout?.seats.filter((seat) => seat.kind === 'window' && !seat.blocked) ?? [];
    const facts = (id: string | undefined) => seatFacts({ number: 'KL9', airline: 'KL', airlineName: 'KLM', aircraft: 'Boeing 787-9', from: get('AMS'), to: get('JFK'), cabin: 'economy', seat: 'window', seatNumber: id ?? null }, noon).join(' ');
    const [first, last] = [seats.find(({ y }) => y > 0), seats.filter(({ y }) => y < 0).at(-1)];
    expect(facts(first?.id)).toContain('sun is on your side');
    expect(facts(first?.id)).toContain('Ahead of the wing');
    expect(facts(last?.id)).toContain('sun is on the other side');
    expect(facts(last?.id)).toContain('Behind the wing');
  });
});
