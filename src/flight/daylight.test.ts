import { describe, expect, it } from 'vitest';
import { sunAt } from '../cabin/seat-facts';
import { momentOf } from './daylight';

const now = new Date('2026-12-24T19:37:00Z');
const heightOf = (wish: Parameters<typeof momentOf>[0], lon: number, lat: number) => sunAt(momentOf(wish, lon, lat, now), lat, lon);

describe('the time of day outside', () => {
  it('is the real one unless another was chosen', () => {
    expect(momentOf('live', 5, 52, now)).toBe(now);
    expect(heightOf('live', 4.8, 52.3).height).toBeLessThan(-18);
  });
  it('puts the sun where it was wished', () => {
    for (const [lon, lat] of [[4.8, 20], [100, 19.9], [-74, 0], [151, -33.9]] as const) {
      expect(heightOf('morning', lon, lat).height).toBeCloseTo(11, 0);
      expect(heightOf('morning', lon, lat).direction).toBeLessThan(180);
      expect(heightOf('day', lon, lat).height).toBeCloseTo(42, 0);
      expect(heightOf('sunset', lon, lat).height).toBeCloseTo(4.5, 0);
      expect(heightOf('sunset', lon, lat).direction).toBeGreaterThan(180);
      expect(heightOf('night', lon, lat).height).toBeCloseTo(-24, 0);
    }
  });
  it('looks to the other half of the year when this one has no such light', () => {
    // In December the sun gets no higher than 14 degrees in Amsterdam.
    expect(heightOf('day', 4.8, 52.3).height).toBeCloseTo(42, 0);
    expect(heightOf('morning', 4.8, 52.3).height).toBeCloseTo(11, 0);
  });
});
