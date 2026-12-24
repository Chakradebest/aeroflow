import { joined } from './jobs';
import { describe, expect, test } from 'vitest';
import { type Building, houseShape, type Mesh, meshOf } from './building-mesh';
import { decode, sample } from './elevation';
import { around, Cache, fromTile, inside, toTile } from './tiles';

describe('tiles', () => {
  test('there and back again', () => {
    const { x, y } = toTile(4.8926, 52.3731, 14);
    expect([Math.floor(x), Math.floor(y)]).toEqual([8414, 5384]);
    const back = fromTile(x, y, 14);
    expect(back.lon).toBeCloseTo(4.8926, 9);
    expect(back.lat).toBeCloseTo(52.3731, 9);
  });
  test('neighbors come nearest first, and across the date line', () => {
    const near = around(4.8926, 52.3731, 14, 1);
    expect(near[0]).toEqual({ z: 14, x: 8414, y: 5384 });
    expect(around(179.999, 0, 4, 1).some(({ x }) => x === 0)).toBe(true);
  });
  test('inside an outline', () => {
    const square = [[0, 0], [10, 0], [10, 10], [0, 10]] as const;
    expect(inside(square, 5, 5)).toBe(true);
    expect(inside(square, 15, 5)).toBe(false);
  });
  test('the cache shares requests, forgets the oldest, and retries failures', async () => {
    let calls = 0;
    const cache = new Cache(2, async (key) => {
      calls++;
      if (key === 'bad') throw new Error('no');
      return key;
    });
    await Promise.all([cache.get('a'), cache.get('a')]);
    expect(calls).toBe(1);
    await cache.get('b');
    await cache.get('c');
    await cache.get('a');
    expect(calls).toBe(4);
    await expect(cache.get('bad')).rejects.toThrow();
    await expect(cache.get('bad')).rejects.toThrow();
    expect(calls).toBe(6);
  });
});

describe('elevation', () => {
  test('colors are heights', () => {
    expect(decode(128, 0, 0)).toBe(0);
    expect(decode(128 + 34, 144, 128)).toBeCloseTo(8848.5);
  });
  test('values between points are blended', () => {
    const slope = Float32Array.from({ length: 256 * 256 }, (_, i) => i % 256);
    expect(sample(slope, 0.5, 0.5)).toBeCloseTo(127.5);
    expect(sample(slope, 0, 0)).toBe(0);
    expect(sample(slope, 1, 1)).toBeCloseTo(255, 1);
  });
});

/** Twice the volume enclosed: only right if every face looks outward. */
function volume({ positions, indices }: Mesh): number {
  let sum = 0;
  const at = (i: number) => [...positions.slice(i * 3, i * 3 + 3)] as [number, number, number];
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((n) => at(indices[i + n] as number)) as unknown as [number[], number[], number[]];
    const [ax, ay, az] = a as [number, number, number];
    const [bx, by, bz] = b as [number, number, number];
    const [cx, cy, cz] = c as [number, number, number];
    sum += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  return sum / 6;
}

describe('buildings', () => {
  const box: [number, number][] = [[0, 0], [10, 0], [10, 20], [0, 20], [0, 0]];
  const yard: [number, number][] = [[2, 2], [8, 2], [8, 8], [2, 8], [2, 2]];
  const house = (rings: Building['rings']): Building => ({ rings, from: 5, to: 35, ground: 0 });

  test('walls and roof enclose the building, whichever way its outline runs', () => {
    // There is no floor, so its part of the volume is missing: a third of base times height.
    const floor = (area: number) => (area * 5) / 3;
    for (const ring of [box, [...box].reverse()])
      expect(volume(meshOf([house([ring])], [1, 1], false))).toBeCloseTo(200 * 30 + floor(200));
    expect(volume(meshOf([house([box, yard])], [1, 1], false))).toBeCloseTo((200 - 36) * 30 + floor(200 - 36));
    expect(volume(meshOf([house([box, [...yard].reverse()])], [1, 1], false))).toBeCloseTo(164 * 30 + floor(164));
  });
  test('it stands on the ground, with a cellar', () => {
    const { positions } = meshOf([{ rings: [box], from: 0, to: 12, ground: 100 }], [1, 1], false);
    const heights = positions.filter((_, i) => i % 3 === 2);
    expect(Math.max(...heights)).toBe(112);
    expect(Math.min(...heights)).toBe(94);
  });
  test('a low wall and equipment stand on tall roofs, inside the outline', () => {
    const large: [number, number][] = [[0, 0], [40, 0], [40, 25], [0, 25]];
    const { positions } = meshOf([{ rings: [large], from: 0, to: 40, ground: 0 }]);
    const at = (axis: number) => positions.filter((_, i) => i % 3 === axis);
    expect(Math.max(...at(2))).toBeGreaterThan(42);
    expect(Math.max(...at(2))).toBeLessThan(47);
    expect([Math.min(...at(0)), Math.max(...at(0)), Math.min(...at(1)), Math.max(...at(1))]).toEqual([0, 40, 0, 25]);
  });
  test('small houses get a pitched roof, closed on all sides', () => {
    const small: [number, number][] = [[0, 0], [12, 0], [12, 8], [0, 8]];
    const rise = 8 * 0.36;
    // Walls up to the eaves, and half as much again under the roof. The cellar has no floor.
    const whole = 96 * (9 - rise) + (96 * rise) / 2;
    for (const ring of [small, [...small].reverse(), [...small.slice(1), small[0] as [number, number]]]) {
      const mesh = meshOf([{ rings: [ring], from: 0, to: 9, ground: 0 }]);
      const cellar = 96 * 6 - (96 * 6) / 3;
      expect(volume(mesh)).toBeCloseTo(whole + cellar + 0, 5);
      const heights = mesh.positions.filter((_, i) => i % 3 === 2);
      expect(Math.max(...heights)).toBeCloseTo(9);
    }
  });
  test('towers, halls and odd shapes stay flat', () => {
    expect(houseShape([[0, 0], [12, 0], [12, 8], [0, 8]], 40)).toBeUndefined();
    expect(houseShape([[0, 0], [60, 0], [60, 40], [0, 40]], 8)).toBeUndefined();
    expect(houseShape([[0, 0], [12, 0], [6, 9]], 8)).toBeUndefined();
    // A point in the middle of a wall doesn't make it another shape.
    expect(houseShape([[0, 0], [6, 0], [12, 0], [12, 8], [0, 8]], 8)).toBeDefined();
  });
  test('the photo is placed from the south west', () => {
    const { photo } = meshOf([{ rings: [[[-50, -50], [50, -50], [50, 50], [-50, 50]]], from: 0, to: 30, ground: 0 }], [100, 100]);
    const across = photo.filter((_, i) => i % 3 === 0);
    expect([Math.min(...across), Math.max(...across)]).toEqual([0, 1]);
  });
  test('broken outlines are left out', () => {
    expect(meshOf([house([[[0, 0], [1, 0]]])]).indices).toHaveLength(0);
    expect(meshOf([{ rings: [box], from: 9, to: 3, ground: 0 }]).indices).toHaveLength(0);
    expect(meshOf([]).positions).toHaveLength(0);
  });
});

test('pieces of a runway are joined, but not those of its neighbor', () => {
  const at = (lon: number, lat: number) => ({ lon, lat });
  // Paris: two parallel runways, each cut by the edge of a tile.
  const found = joined([
    [at(2.525, 49.0247), at(2.549, 49.0258)],
    [at(2.549, 49.0258), at(2.562, 49.0264)],
    [at(2.513, 49.0206), at(2.549, 49.0223)],
    [at(2.549, 49.0223), at(2.5622, 49.0229)],
  ]);
  expect(found).toHaveLength(2);
  for (const [a, b] of found) expect(Math.abs(a.lat - b.lat)).toBeLessThan(0.003);
});
