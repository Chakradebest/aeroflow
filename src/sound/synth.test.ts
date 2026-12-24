import { describe, expect, test } from 'vitest';
import { AIRCRAFT } from '../data/aircraft';
import { cabinSound, labelOf, mixOf, NATURE, PRESETS, SOUNDS } from './library';
import { AIRCRAFT_SOUNDS, render } from './synth';

/** Loudness of one frequency band, with a plain Fourier sum over a few places. */
function band(wave: Float32Array, rate: number, low: number, high: number): number {
  const size = 4096;
  let power = 0;
  let count = 0;
  for (let at = 0; at + size < wave.length; at += Math.floor(wave.length / 24))
    for (let k = Math.ceil((low * size) / rate); k <= (high * size) / rate; k += Math.max(1, Math.floor(((high - low) * size) / rate / 12))) {
      let [re, im] = [0, 0];
      for (let i = 0; i < size; i++) {
        const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
        const a = (2 * Math.PI * k * i) / size;
        re += (wave[at + i] as number) * window * Math.cos(a);
        im += (wave[at + i] as number) * window * Math.sin(a);
      }
      power += re * re + im * im;
      count++;
    }
  return 10 * Math.log10(power / count);
}

const made = new Map(SOUNDS.map(({ id }) => [id, render(id, 24_000)]));

describe('sounds', () => {
  test.each([...made])('%s is loud enough, never clips, and closes its loop', (id, { rate, ears }) => {
    for (const ear of ears) {
      let [sum, peak, jump] = [0, 0, 0];
      for (let i = 0; i < ear.length; i++) {
        const v = ear[i] as number;
        sum += v * v;
        peak = Math.max(peak, Math.abs(v));
        if (i) jump += (v - (ear[i - 1] as number)) ** 2;
      }
      const loud = Math.sqrt(sum / ear.length);
      expect(Number.isFinite(sum)).toBe(true);
      expect(loud, id).toBeGreaterThan(0.015);
      expect(loud, id).toBeLessThan(0.16);
      expect(peak, id).toBeLessThanOrEqual(1);
      // From the last sample to the first is a step like any other.
      const usual = Math.sqrt(jump / ear.length);
      expect(Math.abs((ear[0] as number) - (ear.at(-1) as number)), id).toBeLessThan(usual * 6 + 0.004);
    }
    expect(ears[0].length / rate).toBeGreaterThan(12);
    // Both ears hear something different, or it would sit inside the head.
    let same = 0;
    for (let i = 0; i < 4000; i++) if (ears[0][i] === ears[1][i]) same++;
    expect(same).toBeLessThan(100);
  });

  test('noises have their colors', () => {
    const slope = (id: string) => {
      const { ears, rate } = made.get(id) as ReturnType<typeof render>;
      // Three octaves apart.
      return (band(ears[0], rate, 3200, 4800) - band(ears[0], rate, 400, 600)) / 3;
    };
    expect(slope('white')).toBeCloseTo(0, 0);
    expect(Math.abs(slope('pink') + 3)).toBeLessThan(0.8);
    expect(Math.abs(slope('brown') + 6)).toBeLessThan(1);
  });

  test('every aircraft sounds different, and every type has one', () => {
    const prints = Object.keys(AIRCRAFT_SOUNDS).map((id) => made.get(`aircraft:${id}`)?.ears[0].slice(0, 50).join());
    expect(new Set(prints).size).toBe(prints.length);
    for (const { id } of AIRCRAFT) expect(made.has(cabinSound(id)), id).toBe(true);
    expect(cabinSound('Boeing 787-9')).toBe('aircraft:787');
    expect(cabinSound('ATR 72-600')).toBe('aircraft:atr');
  });

  test('presets only use sounds that exist', () => {
    for (const { mix } of PRESETS) for (const id of Object.keys(mix)) expect(made.has(id), id).toBe(true);
    expect(labelOf('rain')).toBe('Rain');
    expect(NATURE).toHaveLength(10);
  });

  test('a flight has its own cabin unless told otherwise', () => {
    expect(mixOf('cabin', 'Airbus A380-800', [])).toEqual({ 'aircraft:a380': 70 });
    expect(mixOf('silent', 'Airbus A380-800', [])).toEqual({});
    expect(mixOf('Mine', 'Airbus A380-800', [{ name: 'Mine', sounds: { rain: 5 } }])).toEqual({ rain: 5 });
    expect(mixOf('Deleted', 'Airbus A380-800', [])).toEqual({ 'aircraft:a380': 70 });
  });
});
