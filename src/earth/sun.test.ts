import { expect, test } from 'vitest';
import { subsolarPoint, toVector, wrap } from './sun';

test('the sun stands over the tropics at the solstices', () => {
  expect(subsolarPoint(new Date('2026-12-21T20:50:00Z')).lat).toBeCloseTo(-23.44, 1);
  expect(subsolarPoint(new Date('2026-06-21T08:24:00Z')).lat).toBeCloseTo(23.44, 1);
});

test('and over the equator at the equinox', () => {
  expect(Math.abs(subsolarPoint(new Date('2026-03-20T14:46:00Z')).lat)).toBeLessThan(0.1);
});

test('at noon UTC it is near Greenwich, off by the equation of time', () => {
  // Early November: the sun runs about 16.4 minutes ahead, which is 4.1 degrees.
  const { lon } = subsolarPoint(new Date('2026-11-03T12:00:00Z'));
  expect(lon).toBeGreaterThan(-4.4);
  expect(lon).toBeLessThan(-3.8);
});

test('directions match the texture', () => {
  expect(wrap(190)).toBe(-170);
  const [x, y, z] = toVector(0, 90);
  expect([x, y, z].map((n) => Math.round(n) + 0)).toEqual([0, 0, -1]);
});

/** How high the sun stands, in degrees. The globe is lit by exactly this angle. */
function sunHeight(lat: number, lon: number, at: string): number {
  const sun = subsolarPoint(new Date(at));
  const [a, b] = [toVector(lat, lon), toVector(sun.lat, sun.lon)];
  return 90 - (Math.acos(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) * 180) / Math.PI;
}

// Local almanac times on 21 December 2026, in UTC. The sun's edge touches the horizon at -0.83.
test.each([
  ['Amsterdam sunrise', 52.37, 4.9, '2026-12-21T07:48:00Z'],
  ['Amsterdam sunset', 52.37, 4.9, '2026-12-21T15:29:00Z'],
  ['New York sunrise', 40.71, -74.01, '2026-12-21T12:17:00Z'],
  ['New York sunset', 40.71, -74.01, '2026-12-21T21:32:00Z'],
  ['Singapore sunrise', 1.35, 103.82, '2026-12-20T23:01:00Z'],
  ['Sydney sunset', -33.87, 151.21, '2026-12-21T09:05:00Z'],
])('%s is when the almanac says', (_, lat, lon, at) => {
  expect(Math.abs(sunHeight(lat, lon, at) + 0.83)).toBeLessThan(0.7);
});

test('when it is night in the Caribbean, it is day in Asia', () => {
  const at = '2026-12-24T03:00:00Z';
  expect(sunHeight(18.2, -66.5, at)).toBeLessThan(-18);
  expect(sunHeight(35.7, 139.7, at)).toBeGreaterThan(25);
  expect(sunHeight(28.6, 77.2, at)).toBeGreaterThan(5);
});
