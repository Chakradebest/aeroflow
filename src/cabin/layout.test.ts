import { describe, expect, test } from 'vitest';
import { AIRLINES } from '../data/airlines';
import { fullName, aircraftNamed } from '../data/aircraft';
import { canStand, eyeOf, layoutOf, type Layout, seatFor, step, wallAt } from './layout';
import { planOf } from './plans';

const every = AIRLINES.flatMap(({ code, fleet }) =>
  fleet.map((entry) => ({ code, entry, layout: layoutOf(code, entry.aircraft) as Layout })),
);
const name = (code: string, aircraft: string) => `${code} ${aircraft}`;

describe('cabins', () => {
  test('every aircraft of every airline has one, with the same classes as its fleet', () => {
    for (const { code, entry, layout } of every) {
      expect(layout, name(code, entry.aircraft)).toBeDefined();
      const classes = planOf(code, entry.aircraft)?.parts.map(({ cabin }) => cabin);
      expect(classes, name(code, entry.aircraft)).toEqual(entry.cabins);
    }
  });

  test('has exactly the seats that the source gives, per class', () => {
    for (const { code, entry, layout } of every)
      for (const { cabin, seats } of planOf(code, entry.aircraft)?.parts ?? [])
        expect(layout.seats.filter((seat) => seat.cabin === cabin && !seat.blocked).length, `${name(code, entry.aircraft)} ${cabin}`).toBe(seats);
  });

  test('no two seats share a number or a place', () => {
    for (const { code, entry, layout } of every) {
      const numbers = new Set(layout.seats.map(({ id }) => id));
      expect(numbers.size, name(code, entry.aircraft)).toBe(layout.seats.length);
      for (const deck of layout.decks) {
        const sorted = [...deck.seats].sort((a, b) => b.x - a.x || a.y - b.y);
        for (const [i, seat] of sorted.entries()) {
          const next = sorted[i + 1];
          if (next && Math.abs(next.x - seat.x) < 0.4) expect(Math.abs(next.y - seat.y), `${name(code, entry.aircraft)} ${seat.id}`).toBeGreaterThan(0.4);
        }
      }
    }
  });

  test('stay inside the fuselage, with rows that are not too tight', () => {
    for (const { code, entry, layout } of every)
      for (const deck of layout.decks) {
        const label = name(code, entry.aircraft);
        expect(deck.back, label).toBeGreaterThan(-Number.MAX_VALUE);
        for (const seat of deck.seats) {
          expect(Math.abs(seat.y), `${label} ${seat.id}`).toBeLessThan(wallAt(deck.shell, 0.6) - 0.2);
          expect(seat.wide, `${label} ${seat.id}`).toBeGreaterThan(0.75);
        }
        const rows = [...new Set(deck.seats.filter(({ cabin }) => cabin === 'economy').map(({ x }) => x))].sort((a, b) => b - a);
        for (const [i, x] of rows.entries()) if (rows[i + 1] !== undefined) expect(x - (rows[i + 1] as number), label).toBeGreaterThan(0.66);
      }
  });

  test('front seats are in front, and every seat sees from its own place', () => {
    const { seats } = layoutOf('KL', '787-9') as Layout;
    const at = (id: string) => eyeOf(seats.find((seat) => seat.id === id) as (typeof seats)[number]);
    const windows = seats.filter(({ kind }) => kind === 'window');
    expect(new Set(windows.map((seat) => JSON.stringify(eyeOf(seat)))).size).toBe(windows.length);
    expect(at('1A').x).toBeGreaterThan(at('20A').x + 10);
    expect(at('20A').y).toBeGreaterThan(2);
    expect(at('20K').y).toBeLessThan(-2);
  });

  test('one can walk from the first door to the last on every deck', () => {
    for (const { code, entry, layout } of every)
      for (const deck of layout.decks) {
        // A flood over a fine grid of places to stand.
        const size = 0.1;
        const start = { x: deck.doors[0] as number, y: 0 };
        const seen = new Set<string>();
        const open = [[0, 0]];
        let least = start.x;
        while (open.length) {
          const [i = 0, j = 0] = open.pop() ?? [];
          const key = `${i},${j}`;
          const [x, y] = [start.x + i * size, start.y + j * size];
          if (seen.has(key) || !canStand(deck, x, y)) continue;
          seen.add(key);
          least = Math.min(least, x);
          open.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
        }
        expect(least, `${name(code, entry.aircraft)} ${deck.name}`).toBeLessThan((deck.doors.at(-1) as number) + 0.2);
      }
  });

  test('nobody walks through seats or walls', () => {
    for (const { code, entry, layout } of every)
      for (const deck of layout.decks)
        for (const seat of deck.seats) expect(canStand(deck, seat.x, seat.y), `${name(code, entry.aircraft)} ${seat.id}`).toBe(false);
    const deck = (layoutOf('KL', '787-9') as Layout).decks[0];
    if (!deck) throw new Error();
    let place = { x: deck.doors[0] as number, y: 0 };
    for (let i = 0; i < 400; i++) place = step(deck, place, 0, 0.05);
    expect(place.y).toBeLessThan(wallAt(deck.shell, 0.6));
  });

  test('a wish finds a seat in the right class', () => {
    for (const { code, entry, layout } of every)
      for (const cabin of entry.cabins)
        for (const wish of ['window', 'middle', 'aisle'] as const) {
          const seat = seatFor(layout, cabin, wish);
          expect(seat?.cabin, name(code, entry.aircraft)).toBe(cabin);
          expect(seat?.blocked).toBe(false);
        }
  });

  test('names with and without the maker mean the same', () => {
    const aircraft = aircraftNamed('787-9');
    if (!aircraft) throw new Error();
    expect(layoutOf('KL', fullName(aircraft))?.seats.length).toBe(275);
  });
});
