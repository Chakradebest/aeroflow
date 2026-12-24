/**
 * Airlines and what they fly. Every fleet is the passenger fleet in service in the Wikipedia
 * table named by `source`, on the date it gives. Aircraft on order and freighters are left out.
 * Read on 23 December 2026. Check the source again when changing an entry, and move `asOf`.
 */
import type { Cabin } from '../ipc';

export interface FleetEntry {
  aircraft: string;
  /** Classes that the source lists for this type, in at least one configuration. */
  cabins: Cabin[];
  /** The source gave no readable classes, so only Economy is offered. */
  unconfirmed?: true;
  leaving?: true;
}

export interface Airline {
  code: string;
  icao: string;
  callsign: string;
  name: string;
  country: string;
  /** Where its flights usually begin. IATA codes. */
  hubs: string[];
  asOf: string;
  source: string;
  fleet: FleetEntry[];
}

const CLASSES: Record<string, Cabin> = {
  F: 'first',
  J: 'business',
  W: 'premium',
  Y: 'economy',
};

/** "787-9 JWY": the type, then its classes. `?` stands for unconfirmed, `-` for leaving. */
const fleet = (lines: string): FleetEntry[] =>
  lines
    .trim()
    .split('\n')
    .map((line) => {
      const [, aircraft = '', classes = '', marks = ''] = /^\s*(.+) ([FJWY]+)([?-]*)$/.exec(line) ?? [];
      return {
        aircraft,
        cabins: [...classes].map((letter) => CLASSES[letter] as Cabin),
        ...(marks.includes('?') && { unconfirmed: true as const }),
        ...(marks.includes('-') && { leaving: true as const }),
      };
    });

const wiki = (page: string) => `https://en.wikipedia.org/wiki/${page}`;

export const AIRLINES: Airline[] = [
  {
    code: 'KL', icao: 'KLM', callsign: 'KLM', name: 'KLM', country: 'Netherlands',
    hubs: ['AMS'], asOf: 'October 2026', source: wiki('KLM_fleet'),
    fleet: fleet(`
      737-700 JY-
      737-800 JY
      737-900 JY
      A321neo JY
      A330-200 JY-
      A330-300 JY
      A350-900 JWY
      777-200ER JWY-
      777-300ER JWY
      787-9 JWY
      787-10 JWY`),
  },
  {
    code: 'AF', icao: 'AFR', callsign: 'AIRFRANS', name: 'Air France', country: 'France',
    hubs: ['CDG'], asOf: 'October 2026', source: wiki('Air_France_fleet'),
    fleet: fleet(`
      A220-300 Y
      A318-100 Y-
      A319-100 Y-
      A320-200 Y
      A321-200 Y
      A330-200 JWY-
      A350-900 JWY
      777-200ER JWY-
      777-300ER FJWY
      787-9 JWY`),
  },
  {
    code: 'DL', icao: 'DAL', callsign: 'DELTA', name: 'Delta Air Lines', country: 'United States',
    hubs: ['ATL', 'JFK', 'LGA', 'DTW', 'MSP', 'SLC', 'SEA', 'LAX', 'BOS'],
    asOf: 'September 2026', source: wiki('Delta_Air_Lines_fleet'),
    fleet: fleet(`
      717-200 FY-
      737-800 FY
      737-900ER FY
      757-200 Y?
      757-300 FY
      767-300ER Y?-
      767-400ER JWY
      A220-100 FY
      A220-300 FY
      A319-100 FY
      A320-200 FY
      A321-200 FY
      A321neo JWY
      A330-200 JWY
      A330-300 JWY
      A330-900 JWY
      A350-900 Y?`),
  },
  {
    code: 'AI', icao: 'AIC', callsign: 'AIRINDIA', name: 'Air India', country: 'India',
    hubs: ['DEL', 'BOM', 'BLR'], asOf: 'November 2026', source: wiki('Air_India_fleet'),
    fleet: fleet(`
      A319-100 JY-
      A320-200 JY
      A320neo JWY
      A321-200 JY
      A321neo JWY
      A350-900 JWY
      A350-1000 JWY
      777-300ER FJY
      787-8 JWY
      787-9 JWY`),
  },
  {
    code: 'SQ', icao: 'SIA', callsign: 'SINGAPORE', name: 'Singapore Airlines', country: 'Singapore',
    hubs: ['SIN'], asOf: 'November 2026', source: wiki('Singapore_Airlines_fleet'),
    fleet: fleet(`
      737 MAX 8 JY
      777-300ER FJWY
      787-10 JY
      A350-900 JWY
      A350-900ULR JW
      A380-800 FJWY`),
  },
  {
    code: 'EK', icao: 'UAE', callsign: 'EMIRATES', name: 'Emirates', country: 'United Arab Emirates',
    hubs: ['DXB'], asOf: 'November 2026', source: wiki('Emirates_fleet'),
    fleet: fleet(`
      777-200LR JWY
      777-300ER FJWY
      A350-900 JWY
      A380-800 FJWY`),
  },
  {
    code: 'AA', icao: 'AAL', callsign: 'AMERICAN', name: 'American Airlines', country: 'United States',
    hubs: ['DFW', 'CLT', 'ORD', 'MIA', 'PHL', 'PHX', 'JFK', 'LGA', 'LAX', 'DCA'],
    asOf: 'June 2026', source: wiki('American_Airlines_fleet'),
    fleet: fleet(`
      737-800 JY
      737 MAX 8 Y?
      777-200ER JWY
      777-300ER FJWY
      787-8 JWY
      787-9 JWY
      A319-100 JY
      A320-200 JY
      A321-200 JY
      A321neo JY
      A321XLR JWY`),
  },
  {
    code: 'XC', icao: 'CAI', callsign: 'CORENDON', name: 'Corendon Airlines', country: 'Türkiye',
    hubs: ['AYT', 'ADB'], asOf: 'August 2025', source: wiki('Corendon_Airlines'),
    fleet: fleet(`
      737-800 Y?
      737 MAX 8 Y?`),
  },
  {
    code: 'CD', icao: 'CND', callsign: 'DUTCH CORENDON', name: 'Corendon Dutch Airlines',
    country: 'Netherlands', hubs: ['AMS', 'MST'], asOf: 'August 2025',
    source: wiki('Corendon_Dutch_Airlines'),
    fleet: fleet(`
      737 MAX 9 Y?`),
  },
  {
    code: 'OR', icao: 'TFL', callsign: 'ORANGE', name: 'TUI fly Netherlands', country: 'Netherlands',
    hubs: ['AMS', 'EIN', 'RTM'], asOf: 'August 2025', source: wiki('TUI_fly_Netherlands'),
    fleet: fleet(`
      737 MAX 8 Y-
      787-8 WY`),
  },
  {
    code: 'BY', icao: 'TOM', callsign: 'TOMJET', name: 'TUI Airways', country: 'United Kingdom',
    hubs: ['LGW', 'MAN', 'BHX', 'STN', 'BRS', 'NCL', 'GLA', 'EMA'],
    asOf: 'August 2025', source: wiki('TUI_Airways'),
    fleet: fleet(`
      737-800 Y-
      737 MAX 8 Y?
      787-8 WY
      787-9 WY`),
  },
  {
    code: '6E', icao: 'IGO', callsign: 'IFLY', name: 'IndiGo', country: 'India',
    hubs: ['DEL', 'BLR', 'BOM', 'MAA', 'HYD', 'CCU', 'COK'],
    asOf: 'September 2026', source: wiki('IndiGo_fleet'),
    fleet: fleet(`
      A320-200 Y-
      A320neo Y
      A321neo WY
      A321XLR WY
      ATR 72-600 Y`),
  },
  {
    code: 'LH', icao: 'DLH', callsign: 'LUFTHANSA', name: 'Lufthansa', country: 'Germany',
    hubs: ['FRA', 'MUC'], asOf: 'December 2026', source: wiki('Lufthansa_fleet'),
    fleet: fleet(`
      747-400 JWY-
      747-8I FJWY
      787-9 JWY
      A319-100 JY
      A320-200 JY
      A320neo JY
      A321-100 JY
      A321-200 JY
      A321neo JY
      A330-300 JWY-
      A340-300 JWY-
      A350-900 FJWY
      A350-1000 FJWY
      A380-800 FJWY`),
  },
];
