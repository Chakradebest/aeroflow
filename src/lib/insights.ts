/** Figures, filters and achievements, all worked out from the log. Nothing is counted twice or kept apart. */
import type { LogEntry } from '../ipc';

export interface Period {
  /** Start of the week or month. */
  from: number;
  label: string;
  /** Said out loud, and shown in the tooltip. */
  name: string;
  secs: number;
  flights: number;
}

const midnight = (at: Date) => new Date(at.getFullYear(), at.getMonth(), at.getDate());
const monday = (at: Date) => {
  const day = midnight(at);
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return day;
};

/** The last weeks or months, also the empty ones, with the current one at the end. */
export function periods(log: LogEntry[], by: 'week' | 'month', count: number, now = Date.now()): Period[] {
  const today = new Date(now);
  const start = (back: number) => {
    if (by === 'month') return new Date(today.getFullYear(), today.getMonth() - back, 1);
    const day = monday(today);
    day.setDate(day.getDate() - back * 7);
    return day;
  };
  const made = Array.from({ length: count }, (_, i) => {
    const from = start(count - 1 - i);
    const month = from.toLocaleDateString(undefined, { month: 'short' });
    return {
      from: from.getTime(),
      label: by === 'month' ? month : from.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
      name: by === 'month' ? from.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : `Week of ${from.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}`,
      secs: 0,
      flights: 0,
    };
  });
  for (const { startedAt, focusSecs } of log) {
    const own = made.findLast(({ from }) => startedAt >= from);
    if (!own) continue;
    own.secs += focusSecs;
    own.flights++;
  }
  return made;
}

export interface Rank {
  name: string;
  flights: number;
  secs: number;
}

/** Most flown first. */
export function ranking(log: LogEntry[], of: (entry: LogEntry) => string | undefined, most = 5): Rank[] {
  const found = new Map<string, Rank>();
  for (const entry of log) {
    const name = of(entry);
    if (!name) continue;
    const rank = found.get(name) ?? { name, flights: 0, secs: 0 };
    rank.flights++;
    rank.secs += entry.focusSecs;
    found.set(name, rank);
  }
  return [...found.values()].sort((a, b) => b.flights - a.flights || b.secs - a.secs).slice(0, most);
}

export interface Totals {
  secs: number;
  sessions: number;
  completed: number;
  flights: number;
  km: number;
  longest: number;
  cities: number;
  streak: number;
}

export const dayKey = (ms: number) => {
  const at = new Date(ms);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
};

/** The most days in a row, ever. */
export function longestStreak(log: LogEntry[]): number {
  const days = [...new Set(log.map(({ startedAt }) => dayKey(startedAt)))].sort();
  let [best, run, last] = [0, 0, ''];
  for (const day of days) {
    const before = new Date(`${day}T12:00:00`);
    before.setDate(before.getDate() - 1);
    run = dayKey(before.getTime()) === last ? run + 1 : 1;
    best = Math.max(best, run);
    last = day;
  }
  return best;
}

export function totals(log: LogEntry[]): Totals {
  const routes = log.filter(({ flight }) => flight);
  return {
    secs: log.reduce((sum, { focusSecs }) => sum + focusSecs, 0),
    sessions: log.length,
    completed: log.filter(({ outcome }) => outcome === 'completed').length,
    flights: routes.length,
    km: routes.reduce((sum, { flownKm }) => sum + (flownKm ?? 0), 0),
    longest: log.reduce((most, { focusSecs }) => Math.max(most, focusSecs), 0),
    // Only where one really arrived.
    cities: new Set(routes.filter(({ outcome }) => outcome === 'completed').map(({ flight }) => flight?.to.code)).size,
    streak: longestStreak(log),
  };
}

export interface Filter {
  text: string;
  airline: string;
  aircraft: string;
  outcome: '' | LogEntry['outcome'];
  /** YYYY-MM-DD, or empty. */
  day: string;
}
export const NO_FILTER: Filter = { text: '', airline: '', aircraft: '', outcome: '', day: '' };

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function matches(entry: LogEntry, { text, airline, aircraft, outcome, day }: Filter): boolean {
  const { flight } = entry;
  if (airline && flight?.airlineName !== airline) return false;
  if (aircraft && flight?.aircraft !== aircraft) return false;
  if (outcome && entry.outcome !== outcome) return false;
  if (day && dayKey(entry.startedAt) !== day) return false;
  const words = plain(text).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const said = plain(
    [entry.task, entry.category, flight?.number, flight?.airlineName, flight?.aircraft, flight?.from.code, flight?.from.city, flight?.to.code, flight?.to.city, flight?.seatNumber].filter(Boolean).join(' '),
  );
  return words.every((word) => said.includes(word));
}

export interface Achievement {
  id: string;
  title: string;
  what: string;
  have: number;
  need: number;
  /** How `have` is counted. */
  unit: string;
  /** When it was reached. */
  at: number | undefined;
}

/** Longest flight on Earth without a stop is about 15,300 km. Long-haul is usually counted from 4,800. */
const LONG_HAUL_KM = 4800;

type Goal = Omit<Achievement, 'have' | 'at'> & { count: (log: LogEntry[]) => number };
const hours = (log: LogEntry[]) => log.reduce((sum, { focusSecs }) => sum + focusSecs, 0) / 3600;
const done = (log: LogEntry[]) => log.filter(({ outcome }) => outcome === 'completed');
const GOALS: Goal[] = [
  { id: 'first', title: 'First flight', what: 'Complete a flight to a destination.', need: 1, unit: '', count: (log) => done(log).filter(({ flight }) => flight).length },
  { id: 'hour', title: 'Settled in', what: 'Focus for an hour in one go.', need: 60, unit: 'min', count: (log) => Math.max(0, ...log.map(({ focusSecs }) => focusSecs / 60)) },
  { id: 'long', title: 'Long-haul explorer', what: `Fly ${LONG_HAUL_KM.toLocaleString()} km or more in one flight.`, need: LONG_HAUL_KM, unit: 'km', count: (log) => Math.max(0, ...log.map(({ flownKm }) => flownKm ?? 0)) },
  { id: 'night', title: 'Night flyer', what: 'Complete five sessions that started between 9 PM and 5 AM.', need: 5, unit: '', count: (log) => done(log).filter(({ startedAt }) => [21, 22, 23, 0, 1, 2, 3, 4].includes(new Date(startedAt).getHours())).length },
  { id: 'streak', title: 'Consistent traveler', what: 'Focus seven days in a row.', need: 7, unit: 'days', count: longestStreak },
  { id: 'cities', title: 'Stamps in the passport', what: 'Land in ten different cities.', need: 10, unit: '', count: (log) => totals(log).cities },
  { id: 'world', title: 'Around the world', what: 'Fly 40,075 km in total, once around the equator.', need: 40_075, unit: 'km', count: (log) => totals(log).km },
  { id: 'fleet', title: 'Type rated', what: 'Fly eight different types of aircraft.', need: 8, unit: '', count: (log) => new Set(log.map(({ flight }) => flight?.aircraft).filter(Boolean)).size },
  { id: 'champion', title: 'Focus champion', what: 'Focus for 100 hours in total.', need: 100, unit: 'h', count: hours },
];

export function achievements(log: LogEntry[]): Achievement[] {
  const old = [...log].sort((a, b) => a.endedAt - b.endedAt);
  return GOALS.map(({ count, ...goal }) => {
    const have = count(old);
    let at: number | undefined;
    if (have >= goal.need) {
      // Counting only ever goes up, so the moment is found by halving.
      let [low, high] = [1, old.length];
      while (low < high) {
        const middle = (low + high) >> 1;
        if (count(old.slice(0, middle)) >= goal.need) high = middle;
        else low = middle + 1;
      }
      at = old[low - 1]?.endedAt;
    }
    return { ...goal, have, at };
  });
}

/** The membership card. It counts hours of focus and nothing else, so nobody is pushed to fly further. */
export const TIERS = [
  { name: 'Blue', hours: 0 },
  { name: 'Silver', hours: 10 },
  { name: 'Gold', hours: 40 },
  { name: 'Platinum', hours: 120 },
  { name: 'Black', hours: 300 },
] as const;

export function membership(log: LogEntry[]) {
  const { secs, km, flights, cities } = totals(log);
  const hours = secs / 3600;
  const index = TIERS.findLastIndex((tier) => hours >= tier.hours);
  const first = log.reduce<number | undefined>((least, { startedAt }) => Math.min(least ?? startedAt, startedAt), undefined);
  return { tier: TIERS[index] ?? TIERS[0], next: TIERS[index + 1], hours, km, flights, cities, since: first };
}
