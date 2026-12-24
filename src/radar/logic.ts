import { AIRLINES } from '../data/airlines';
import { along, distanceKm } from '../flight/route';
import type { Contact } from './types';

/** Models for the ICAO type codes. Types that aren't here get a plain marker, not a wrong shape. */
const MODELS: Record<string, string> = {
  BCS1: 'a220-100', BCS3: 'a220-300', A318: 'a318-100', A319: 'a319-100', A19N: 'a319-100',
  A320: 'a320-200', A321: 'a321-200', A20N: 'a320neo', A21N: 'a321neo', A332: 'a330-200',
  A333: 'a330-300', A338: 'a330-900', A339: 'a330-900', A343: 'a340-300', A359: 'a350-900',
  A35K: 'a350-1000', A388: 'a380-800', B712: '717-200', B737: '737-700', B738: '737-800',
  B739: '737-900', B37M: '737-max-8', B38M: '737-max-8', B39M: '737-max-9', B744: '747-400',
  B748: '747-8i', B752: '757-200', B753: '757-300', B763: '767-300er', B764: '767-400er',
  B772: '777-200er', B77L: '777-200lr', B77W: '777-300er', B788: '787-8', B789: '787-9',
  B78X: '787-10', AT75: 'atr-72-600', AT76: 'atr-72-600', AT72: 'atr-72-600',
};
export const modelFor = (type: string | undefined) => (type ? MODELS[type] : undefined);

/** Who flies it, as far as the first letters of the callsign say. */
export function operatorOf(callsign: string | undefined): string | undefined {
  const code = /^([A-Z]{3})\d/.exec(callsign ?? '')?.[1];
  return code && (AIRLINES.find(({ icao }) => icao === code)?.name ?? code);
}

/** Older than this, a position says little about where the aircraft is now. */
export const STALE_MS = 60_000;

/** Where it probably is now, if it went on as it was. Only for a short while. */
export function estimate(contact: Contact, now: number): { lat: number; lon: number } {
  const { lat, lon, speed, track, grounded } = contact;
  const seconds = Math.min(STALE_MS, Math.max(0, now - contact.seenAt)) / 1000;
  if (!speed || track === undefined || grounded || seconds === 0) return { lat, lon };
  // A quarter of the way around the Earth in this direction, and a small part of the way there.
  const rad = Math.PI / 180;
  const [phi, turn] = [lat * rad, track * rad];
  const far = {
    lat: Math.asin(Math.cos(phi) * Math.cos(turn)) / rad,
    lon: lon + Math.atan2(Math.sin(turn), -Math.sin(phi) * Math.cos(turn)) / rad,
  };
  return along({ lat, lon }, far, ((speed / 3600) * seconds) / distanceKm({ lat, lon }, far));
}

export interface Filters {
  text: string;
  /** In meters. */
  lowest: number;
  highest: number;
  /** In km/h. */
  slowest: number;
  grounded: boolean;
}
export const EVERYTHING: Filters = { text: '', lowest: 0, highest: 15_000, slowest: 0, grounded: true };

/** What wasn't reported can't be compared, so such aircraft only pass filters that are open. */
export function passes(contact: Contact, filters: Filters): boolean {
  if (contact.grounded && !filters.grounded) return false;
  if (filters.lowest > 0 && !((contact.altitude ?? -1) >= filters.lowest)) return false;
  if (filters.highest < 15_000 && !((contact.altitude ?? 1e9) <= filters.highest)) return false;
  if (filters.slowest > 0 && !((contact.speed ?? -1) >= filters.slowest)) return false;
  const wanted = filters.text.trim().toUpperCase();
  if (!wanted) return true;
  const said = [contact.callsign, contact.registration, contact.type, operatorOf(contact.callsign)];
  return said.some((word) => word?.toUpperCase().includes(wanted));
}

/** The way an aircraft went while the screen was open. */
export class Trails {
  private readonly known = new Map<string, { lat: number; lon: number; altitude: number; at: number }[]>();

  add(contacts: Contact[]) {
    for (const { id, lat, lon, altitude = 0, seenAt } of contacts) {
      const trail = this.known.get(id) ?? [];
      const last = trail.at(-1);
      if (!last || (seenAt > last.at && (last.lat !== lat || last.lon !== lon)))
        trail.push({ lat, lon, altitude, at: seenAt });
      this.known.set(id, trail.slice(-200));
    }
    const limit = Date.now() - 20 * 60_000;
    for (const [id, trail] of this.known) if ((trail.at(-1)?.at ?? 0) < limit) this.known.delete(id);
  }

  of = (id: string) => this.known.get(id) ?? [];
}
