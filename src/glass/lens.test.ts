import { expect, test } from 'vitest';
import { lensMap } from './lens';
import { settles, travelAt } from './spring';

const [width, height] = [80, 60];
const shape = { width, height, radius: 16, edge: 12 };
const reader = (map: Uint8ClampedArray) => (x: number, y: number) => map[(y * width + x) * 4] ?? 0;

test('the middle is flat and opposite edges bend opposite ways', () => {
  const at = reader(lensMap(shape));
  expect(at(40, 30)).toBe(128);
  expect(at(0, 30)).toBeGreaterThan(200);
  expect(at(79, 30)).toBeLessThan(56);
});

test('splay carries the bending toward the middle, and zoom pulls everything inward', () => {
  const plain = reader(lensMap(shape));
  const splayed = reader(lensMap({ ...shape, splay: 1 }));
  expect(plain(16, 30)).toBe(128);
  expect(splayed(16, 30)).toBeGreaterThan(140);
  const zoomed = reader(lensMap({ ...shape, zoom: 1.2, reach: 20 }));
  expect(zoomed(20, 30)).toBeGreaterThan(128);
  expect(zoomed(60, 30)).toBeLessThan(128);
});

test('a spring starts where it is, swings past a little, and ends where it should', () => {
  const travel = { from: 0, to: 100, velocity: 0 };
  expect(travelAt(travel, 0).place).toBe(0);
  const end = settles(travel);
  expect(Math.abs(travelAt(travel, end).place - 100)).toBeLessThan(0.5);
  const highest = Math.max(...Array.from({ length: 100 }, (_, i) => travelAt(travel, (i / 100) * end).place));
  expect(highest).toBeGreaterThan(100);
  expect(highest).toBeLessThan(112);
});
