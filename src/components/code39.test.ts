import { expect, test } from 'vitest';
import { bars, SIGNS } from './code39';

test('every sign has three wide elements and is the only one like it', () => {
  const signs = Object.values(SIGNS);
  for (const sign of signs) {
    expect(sign).toHaveLength(9);
    expect([...sign].filter((kind) => kind === 'w')).toHaveLength(3);
  }
  expect(new Set(signs).size).toBe(signs.length);
});

test('text stands between two stars, with a gap after each sign', () => {
  expect(bars('KL9').length).toBe(5 * 10);
  expect(bars('KL9')[0]).toEqual({ width: 1, dark: true });
});
