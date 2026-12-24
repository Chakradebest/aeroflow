import { expect, test } from 'vitest';
import { lensMap } from './lens';

test('the middle is flat and opposite edges bend opposite ways', () => {
  const [width, height] = [80, 60];
  const map = lensMap(width, height, 16, 12);
  const at = (x: number, y: number) => map[(y * width + x) * 4] ?? 0;
  expect(at(40, 30)).toBe(128);
  expect(at(0, 30)).toBeGreaterThan(200);
  expect(at(79, 30)).toBeLessThan(56);
});
