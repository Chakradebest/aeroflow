/** The flight being put together on Create flight. */
import { aircraftNamed, fullName } from '../data/aircraft';
import type { Airport } from '../data/airports';
import { AIRLINES, type Airline, type FleetEntry } from '../data/airlines';
import type { Cabin, Flight, Place, Plan, SeatWish } from '../ipc';
import { layoutOf, type Seat, seatById, seatFor } from '../cabin/layout';
import { distanceKm, realSeconds, virtualNumber } from './route';

export interface Draft {
  from: Place | null;
  to: Place | null;
  airline: string;
  aircraft: string;
  cabin: Cabin;
  seat: SeatWish;
  /** Chosen on the seat map. Otherwise a seat is found that fits. */
  seatNumber: string | null;
  /** `to` was drawn by lot, and stays a secret until landing. */
  mystery: boolean;
  /** As long as the real flight takes, instead of `plan`. */
  realTime: boolean;
  plan: Plan;
  task: string;
}

export const EMPTY: Draft = {
  from: null,
  to: null,
  airline: 'KL',
  aircraft: '787-9',
  cabin: 'economy',
  seat: 'window',
  seatNumber: null,
  mystery: false,
  realTime: false,
  plan: { kind: 'countdown', secs: 50 * 60 },
  task: '',
};

export const airlineOf = (code: string): Airline =>
  AIRLINES.find((airline) => airline.code === code) ?? (AIRLINES[0] as Airline);

export const entryOf = (draft: Draft): FleetEntry | undefined =>
  airlineOf(draft.airline).fleet.find(({ aircraft }) => aircraft === draft.aircraft);

/** `undefined` if the range isn't known. */
export function reaches(aircraft: string, km: number): boolean | undefined {
  const range = aircraftNamed(aircraft)?.rangeKm;
  return range == null ? undefined : range >= km;
}

/** The smallest type that can fly this far, preferring those that are staying. */
export function suitable(airline: Airline, km: number): string {
  const range = (entry: FleetEntry) => aircraftNamed(entry.aircraft)?.rangeKm ?? 0;
  const [best] = [...airline.fleet].sort((a, b) => {
    const [x, y] = [range(a), range(b)];
    const [near, far] = [x >= km, y >= km];
    if (near !== far) return near ? -1 : 1;
    if (!near) return y - x;
    return Number(a.leaving ?? false) - Number(b.leaving ?? false) || x - y;
  });
  return best?.aircraft ?? '';
}

export const kmOf = ({ from, to }: Pick<Draft, 'from' | 'to'>) =>
  from && to ? distanceKm(from, to) : undefined;

/** Applies a change, and whatever has to change with it. */
export function edit(draft: Draft, change: Partial<Draft>): Draft {
  const next = { ...draft, ...change };
  // Whoever chooses a place knows it.
  if ('to' in change && !change.mystery) next.mystery = false;
  const airline = airlineOf(next.airline);
  const km = kmOf(next);
  const known = airline.fleet.some(({ aircraft }) => aircraft === next.aircraft);
  const moved = 'from' in change || 'to' in change || 'airline' in change;
  if (!known || (moved && km !== undefined && reaches(next.aircraft, km) === false))
    next.aircraft = suitable(airline, km ?? 0);
  if (!entryOf(next)?.cabins.includes(next.cabin))
    next.cabin = entryOf(next)?.cabins.at(-1) ?? 'economy';
  // A seat number belongs to one aircraft, one class and one kind of seat.
  const same = (['airline', 'aircraft', 'cabin', 'seat'] as const).every((key) => next[key] === draft[key]);
  if (!same && !('seatNumber' in change)) next.seatNumber = null;
  return next;
}

/** The seat on the ticket. */
export function seatOf({ airline, aircraft, cabin, seat, seatNumber }: Draft): Seat | undefined {
  const layout = layoutOf(airline, aircraft);
  return layout && (seatById(layout, seatNumber) ?? seatFor(layout, cabin, seat));
}

export const planOf = (draft: Draft): Plan => {
  const km = kmOf(draft);
  return draft.realTime && km !== undefined
    ? { kind: 'countdown', secs: realSeconds(km, aircraftNamed(draft.aircraft)?.cruiseKmh) }
    : draft.plan;
};

export function flightOf(draft: Draft, sound = 'cabin'): Flight | undefined {
  const { from, to, cabin } = draft;
  const own = seatOf(draft);
  const aircraft = aircraftNamed(draft.aircraft);
  if (!from || !to || from.code === to.code || !aircraft) return undefined;
  const airline = airlineOf(draft.airline);
  return {
    number: virtualNumber(airline.code, from.code, to.code),
    airline: airline.code,
    airlineName: airline.name,
    aircraft: fullName(aircraft),
    from,
    to,
    cabin,
    seat: own?.kind ?? draft.seat,
    seatNumber: own?.id ?? null,
    sound,
    ...(draft.mystery && { mystery: true }),
  };
}

/** What may be shown of where a flight goes. */
export const goalOf = ({ to, mystery }: Pick<Flight, 'to' | 'mystery'>): Pick<Place, 'code' | 'city'> => (mystery ? { code: '???', city: 'a surprise' } : to);

/** Draws a large airport by lot, one that this aircraft can reach. */
export function surprise(airports: Airport[], from: Place, aircraft: string): Airport | undefined {
  const range = (aircraftNamed(aircraft)?.rangeKm ?? 5000) * 0.95;
  const fitting = airports.filter((airport) => {
    if (airport.size < 2 || airport.code === from.code) return false;
    const km = distanceKm(from, airport);
    return km > 350 && km < range;
  });
  return fitting[Math.floor(Math.random() * fitting.length)];
}

const CABINS: Record<Cabin, string> = {
  first: 'First',
  business: 'Business',
  premium: 'Premium Economy',
  economy: 'Economy',
};

export const cabinName = (airline: string, cabin: Cabin) =>
  airline === '6E' && cabin === 'premium' ? 'Stretch' : CABINS[cabin];

/** "23A, window", or only the kind for older flights. */
export const seatName = ({ seat, seatNumber }: Pick<Flight, 'seat' | 'seatNumber'>) =>
  seatNumber ? `${seatNumber}, ${seat}` : `${SEATS[seat]} seat`;

export const SEATS: Record<SeatWish, string> = {
  window: 'Window',
  middle: 'Middle',
  aisle: 'Aisle',
};
