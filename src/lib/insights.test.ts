import { describe, expect, test } from 'vitest';
import type { LogEntry } from '../ipc';
import { achievements, longestStreak, matches, NO_FILTER, periods, ranking, totals } from './insights';
import { membership } from './insights';

const place = (code: string, city: string) => ({ code, city, name: city, lat: 0, lon: 0 });
let next = 1;
const entry = (at: string, minutes: number, more: Partial<LogEntry> = {}): LogEntry => {
  const startedAt = new Date(at).getTime();
  return { id: next++, startedAt, endedAt: startedAt + minutes * 60_000, focusSecs: minutes * 60, outcome: 'completed', task: '', category: '', flight: null, flownKm: null, ...more };
};
const flight = (to: string, city: string, aircraft = 'Boeing 787-9', airlineName = 'KLM') => ({
  number: 'KL9001', airline: 'KL', airlineName, aircraft, from: place('AMS', 'Amsterdam'), to: place(to, city), cabin: 'economy' as const, seat: 'window' as const, seatNumber: '23A',
});
const LOG = [
  entry('2026-12-23T22:10', 50, { task: 'Thèse', flight: flight('JFK', 'New York'), flownKm: 5850 }),
  entry('2026-12-22T10:00', 25, { flight: flight('ZRH', 'Zürich', 'Airbus A320neo', 'Lufthansa'), flownKm: 300, outcome: 'endedEarly' }),
  entry('2026-12-21T09:00', 25),
  entry('2026-12-20T23:50', 25),
  entry('2026-11-30T09:00', 90),
];
const NOW = new Date('2026-12-24T12:00').getTime();

describe('figures from the log', () => {
  test('weeks start on Monday, and empty ones are there too', () => {
    const weeks = periods(LOG, 'week', 5, NOW);
    expect(weeks.map(({ secs }) => secs / 60)).toEqual([0, 90, 0, 25, 100]);
    expect(weeks.at(-1)?.secs).toBe(100 * 60);
    expect(weeks.at(-2)?.secs).toBe(25 * 60);
    expect(weeks[0]?.from).toBe(new Date('2026-11-23T00:00').getTime());
    expect(weeks.reduce((sum, { flights }) => sum + flights, 0)).toBe(5);
  });
  test('months, across the end of a year', () => {
    const months = periods(LOG, 'month', 3, new Date('2027-01-05T12:00').getTime());
    expect(months.map(({ secs }) => secs / 60)).toEqual([90, 125, 0]);
  });
  test('totals count arrivals, not departures', () => {
    expect(totals(LOG)).toMatchObject({ secs: 215 * 60, sessions: 5, completed: 4, flights: 2, km: 6150, longest: 5400, cities: 1, streak: 4 });
    expect(totals([])).toMatchObject({ secs: 0, longest: 0, streak: 0 });
  });
  test('a streak crosses months and the change to summer time', () => {
    const days = ['2026-03-28', '2026-03-29', '2026-03-30', '2026-03-31', '2026-04-01', '2026-04-03'];
    expect(longestStreak(days.map((day) => entry(`${day}T08:00`, 25)))).toBe(5);
  });
  test('rankings', () => {
    expect(ranking(LOG, ({ flight }) => flight?.airlineName).map(({ name }) => name)).toEqual(['KLM', 'Lufthansa']);
  });
});

describe('finding flights', () => {
  const find = (filter: Partial<typeof NO_FILTER>) => LOG.filter((one) => matches(one, { ...NO_FILTER, ...filter })).length;
  test('by any word, with or without accents', () => {
    expect(find({ text: 'these' })).toBe(1);
    expect(find({ text: 'zurich lufthansa' })).toBe(1);
    expect(find({ text: '23a' })).toBe(2);
    expect(find({ text: 'tokyo' })).toBe(0);
    expect(find({})).toBe(5);
  });
  test('by the other filters', () => {
    expect(find({ airline: 'KLM' })).toBe(1);
    expect(find({ outcome: 'endedEarly' })).toBe(1);
    expect(find({ day: '2026-12-20' })).toBe(1);
    expect(find({ aircraft: 'Airbus A320neo', outcome: 'completed' })).toBe(0);
  });
});

describe('achievements', () => {
  const of = (log: LogEntry[], id: string) => achievements(log).find((one) => one.id === id);
  test('know when they were reached', () => {
    expect(of(LOG, 'first')?.at).toBe(LOG[0]?.endedAt);
    expect(of(LOG, 'hour')?.at).toBe(LOG[4]?.endedAt);
    expect(of(LOG, 'long')?.at).toBe(LOG[0]?.endedAt);
  });
  test('show how far one is otherwise', () => {
    expect(of(LOG, 'streak')).toMatchObject({ have: 4, need: 7, at: undefined });
    expect(of(LOG, 'night')?.have).toBe(2);
    expect(achievements([]).every(({ have, at }) => have === 0 && at === undefined)).toBe(true);
  });
});

test('the membership card counts hours, and says what comes next', () => {
  const entry = (hours: number) => ({ id: 1, startedAt: 1_000, endedAt: 2_000, focusSecs: hours * 3600, outcome: 'completed' as const, task: '', category: '', plan: { kind: 'open' as const }, flight: null, flownKm: null });
  expect(membership([]).tier.name).toBe('Blue');
  expect(membership([entry(9.9)]).next?.name).toBe('Silver');
  expect(membership([entry(30), entry(10)]).tier.name).toBe('Gold');
  expect(membership([entry(900)]).next).toBeUndefined();
});
