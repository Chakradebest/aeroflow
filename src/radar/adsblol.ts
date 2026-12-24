import { invoke } from '@tauri-apps/api/core';
import type { Contact, RadarSource, Route, Sweep } from './types';

const FOOT = 0.3048;
const KNOT = 1.852;

interface Raw {
  hex?: string; flight?: string; r?: string; t?: string; lat?: number; lon?: number;
  alt_baro?: number | 'ground'; alt_geom?: number; gs?: number; track?: number; true_heading?: number;
  baro_rate?: number; geom_rate?: number; squawk?: string; dbFlags?: number; seen_pos?: number;
  lastPosition?: { lat: number; lon: number; seen_pos: number };
}

const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

/** Reads the service's answer. Whatever is missing or strange stays out. */
export function read(body: string): Sweep {
  const { ac, now } = JSON.parse(body) as { ac?: Raw[]; now?: number };
  const at = number(now) ?? Date.now();
  const contacts: Contact[] = [];
  for (const raw of Array.isArray(ac) ? ac : []) {
    const id = text(raw.hex);
    const lat = number(raw.lat) ?? number(raw.lastPosition?.lat);
    const lon = number(raw.lon) ?? number(raw.lastPosition?.lon);
    if (!id || lat === undefined || lon === undefined || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const grounded = raw.alt_baro === 'ground';
    const feet = number(raw.alt_baro) ?? number(raw.alt_geom);
    const seen = number(raw.lat) === undefined ? raw.lastPosition?.seen_pos : raw.seen_pos;
    const rate = number(raw.baro_rate) ?? number(raw.geom_rate);
    const speed = number(raw.gs);
    contacts.push({
      id, lat, lon, grounded,
      callsign: text(raw.flight), registration: text(raw.r), type: text(raw.t),
      altitude: grounded ? 0 : feet === undefined ? undefined : Math.max(0, feet * FOOT),
      speed: speed === undefined ? undefined : speed * KNOT,
      track: number(raw.track) ?? number(raw.true_heading),
      climb: rate === undefined ? undefined : (rate * FOOT) / 60,
      squawk: text(raw.squawk),
      military: ((number(raw.dbFlags) ?? 0) & 1) === 1,
      seenAt: at - (number(seen) ?? 0) * 1000,
    });
  }
  return { contacts, at };
}

/** Routes are gathered by volunteers. `plausible` is the service's own check against the position. */
export function readRoute(body: string): Route | undefined {
  // Nothing known is answered with nothing at all.
  if (!body.trim()) return undefined;
  const [found] = JSON.parse(body) as {
    plausible?: number | boolean;
    _airports?: { iata?: string; icao?: string; location?: string; name?: string }[];
  }[];
  const airports = found?._airports ?? [];
  if (!found?.plausible || airports.length < 2) return undefined;
  const end = (airport: (typeof airports)[number] | undefined) => ({
    code: airport?.iata || airport?.icao || '',
    name: airport?.location || airport?.name || '',
  });
  const [from, to] = [end(airports[0]), end(airports.at(-1))];
  return from.code && to.code ? { from, to } : undefined;
}

const ask = async (command: string, order: Record<string, unknown>) =>
  invoke<{ body: string; left: number | null }>(command, order);

export const ADSB_LOL: RadarSource = {
  id: 'adsblol',
  label: 'adsb.lol',
  demo: false,
  credit: 'Live positions: adsb.lol and its volunteers, ODbL 1.0',
  reach: 463,
  every: 15,
  async around(lat, lon, radiusKm) {
    const { body, left } = await ask('radar_around', { lat, lon, radius: Math.ceil(radiusKm / KNOT) });
    return { ...read(body), left: left ?? undefined };
  },
  async find(typed) {
    const clean = typed.trim().toUpperCase().replace(/\s/g, '');
    // Registrations have a dash, or are American ones that start with N and a digit.
    const kind = /-|^N\d/.test(clean) ? 'reg' : 'callsign';
    return read((await ask('radar_find', { kind, text: clean })).body).contacts[0];
  },
  async route({ callsign, lat, lon }) {
    if (!callsign) return undefined;
    return readRoute((await ask('radar_route', { callsign, lat, lon })).body);
  },
};
