import { AIRLINES } from '../data/airlines';
import { loadAirports } from '../data/airports';
import { distanceKm, statusAt } from '../flight/route';
import type { Contact, RadarSource } from './types';

/** ICAO codes for a few types, enough to look varied. */
const CODES: Record<string, string> = {
  '787-9': 'B789', '737-800': 'B738', A320neo: 'A20N', 'A350-900': 'A359', 'A380-800': 'A388', '777-300ER': 'B77W',
};

/** Invented flights that go around forever, for trying the screen without a connection. */
async function all(at: number): Promise<Contact[]> {
  const airports = await loadAirports();
  const found: Contact[] = [];
  AIRLINES.forEach((airline, a) => {
    const home = airports.find(({ code }) => code === airline.hubs[0]);
    if (!home) return;
    const large = airports.filter(({ size, code }) => size === 2 && code !== home.code);
    for (let n = 0; n < 14; n++) {
      const away = large[(a * 97 + n * 61) % large.length];
      if (!away || distanceKm(home, away) < 300) continue;
      const [from, to] = n % 2 ? [home, away] : [away, home];
      const hours = distanceKm(from, to) / 850;
      const share = (at / 3_600_000 / hours + n * 0.37 + a * 0.13) % 1;
      const { position, heading, altitude } = statusAt({ from, to, aircraft: 'Airbus' }, share);
      const types = airline.fleet.map((entry) => CODES[entry.aircraft]).filter((code) => code !== undefined);
      found.push({
        id: `demo${a}-${n}`, ...position, track: heading, altitude, grounded: altitude === 0,
        callsign: `${airline.icao}${100 + n * 7}`, type: types[n % Math.max(1, types.length)] ?? 'A20N',
        registration: undefined, speed: 850, climb: 0, squawk: undefined, military: false, seenAt: at,
      });
    }
  });
  return found;
}

export const DEMO: RadarSource = {
  id: 'demo',
  label: 'Demonstration',
  demo: true,
  credit: 'Demonstration: these flights are made up',
  reach: 20_000,
  every: 5,
  async around(lat, lon, radiusKm) {
    const at = Date.now();
    const contacts = (await all(at)).filter((contact) => distanceKm({ lat, lon }, contact) < radiusKm);
    return { contacts, at };
  },
  find: async (typed) => (await all(Date.now())).find(({ callsign }) => callsign === typed.trim().toUpperCase()),
  route: async () => undefined,
};
