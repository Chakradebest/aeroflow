import type { Place } from '../ipc';

export interface Airport extends Place {
  icao: string;
  country: string;
  /** 2 for the largest, 0 for the smallest. */
  size: number;
  /** For searching: lower case, without accents. */
  words: { city: string; name: string; country: string };
}

/** "Málaga" and "malaga" are the same city, and so are "İstanbul" and "istanbul". */
export const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ø/g, 'o')
    .replace(/ł/g, 'l')
    .replace(/ß/g, 'ss')
    .replace(/æ/g, 'ae');

type Row = [string, string, string, string, string, number, number, number];

let loading: Promise<Airport[]> | undefined;

/** Loaded the first time it is needed: it is 4,000 airports. */
export function loadAirports(): Promise<Airport[]> {
  loading ??= import('./airports.json').then(({ default: data }) => {
    const countries: Record<string, string> = data.countries;
    return (data.airports as Row[]).map(([code, icao, name, city, iso, lat, lon, size]) => {
      const country = countries[iso] ?? iso;
      const words = { city: plain(city), name: plain(name), country: plain(country) };
      return { code, icao, name, city, country, lat, lon, size, words };
    });
  });
  return loading;
}

/** How well an airport fits what was typed. 0 is not at all. */
function fit({ code, icao, words }: Airport, query: string): number {
  const upper = query.toUpperCase();
  if (code === upper) return 100;
  if (icao === upper) return 95;
  if (words.city === query) return 90;
  if (words.city.startsWith(query)) return 70;
  if (words.name.startsWith(query)) return 60;
  const inside = (text: string) => ` ${text}`.includes(` ${query}`);
  if (inside(words.city)) return 50;
  if (inside(words.name)) return 40;
  if (words.country.startsWith(query)) return 20;
  // "london gatwick": every word has to be somewhere.
  const parts = query.split(/[\s,]+/).filter(Boolean);
  const all = `${words.city} ${words.name} ${words.country} ${code.toLowerCase()}`;
  return parts.length > 1 && parts.every((part) => ` ${all}`.includes(` ${part}`)) ? 30 : 0;
}

export function searchAirports(airports: Airport[], typed: string, most = 8): Airport[] {
  const query = plain(typed.trim());
  if (!query) return [];
  return airports
    .map((airport) => ({ airport, score: fit(airport, query) }))
    .filter(({ score }) => score > 0)
    .map(({ airport, score }) => ({ airport, score: score + airport.size * 8 }))
    .sort((a, b) => b.score - a.score || a.airport.city.localeCompare(b.airport.city))
    .slice(0, most)
    .map(({ airport }) => airport);
}
