/** Where one can fly in a given time: the wish first, and then the places that fit it. */
import { aircraftNamed } from '../data/aircraft';
import type { Airline } from '../data/airlines';
import type { Airport } from '../data/airports';
import type { Place } from '../ipc';
import { reaches, suitable } from './draft';
import { distanceKm, realSeconds } from './route';

export interface Departure {
  airport: Airport;
  aircraft: string;
  secs: number;
  km: number;
}

/** Large airports whose flight takes about this long, the closest first, and spread over countries. */
export function departuresFor(airports: Airport[], from: Place, secs: number, airline: Airline, most = 5): Departure[] {
  const room = Math.max(5 * 60, secs * 0.08);
  const fitting: (Departure & { off: number })[] = [];
  for (const airport of airports) {
    if (airport.size < 1 || airport.code === from.code) continue;
    const km = distanceKm(from, airport);
    if (km < 80) continue;
    const aircraft = suitable(airline, km);
    if (reaches(aircraft, km) === false) continue;
    const takes = realSeconds(km, aircraftNamed(aircraft)?.cruiseKmh);
    const off = Math.abs(takes - secs);
    if (off <= room) fitting.push({ airport, aircraft, secs: takes, km, off: off + (2 - airport.size) * 900 });
  }
  fitting.sort((a, b) => a.off - b.off || a.airport.city.localeCompare(b.airport.city));
  const chosen: typeof fitting = [];
  const seen = new Map<string, number>();
  const cities = new Set<string>();
  // Two of a country at most, as long as there are others.
  for (const limit of [1, 2, 99])
    for (const one of fitting) {
      if (chosen.length >= most) break;
      const { country, city } = one.airport;
      if (chosen.includes(one) || cities.has(city) || (seen.get(country) ?? 0) >= limit) continue;
      chosen.push(one);
      cities.add(city);
      seen.set(country, (seen.get(country) ?? 0) + 1);
    }
  return chosen.sort((a, b) => a.secs - b.secs).map(({ off: _, ...one }) => one);
}
