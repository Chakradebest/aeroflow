/**
 * Aircraft that the airlines in airlines.ts fly. Range and cruise speed are the published
 * figures in each family's specifications on Wikipedia, read on 23 December 2026. Where a
 * page gave none, it says so here with `null` rather than with a guess.
 */
export interface Aircraft {
  id: string;
  manufacturer: 'Airbus' | 'Boeing' | 'ATR';
  family: string;
  variant: string;
  rangeKm: number | null;
  cruiseKmh: number | null;
  source: string;
}

type Row = [variant: string, rangeKm: number | null];
const family = (
  manufacturer: Aircraft['manufacturer'],
  name: string,
  page: string,
  cruiseKmh: number | null,
  rows: Row[],
): Aircraft[] =>
  rows.map(([variant, rangeKm]) => ({
    id: variant,
    manufacturer,
    family: name,
    variant,
    rangeKm,
    cruiseKmh,
    source: `https://en.wikipedia.org/wiki/${page}`,
  }));

export const AIRCRAFT: Aircraft[] = [
  ...family('Airbus', 'A220', 'Airbus_A220', null, [
    ['A220-100', 6300],
    ['A220-300', 6200],
  ]),
  ...family('Airbus', 'A320', 'Airbus_A320_family', 829, [
    ['A318-100', 5700],
    ['A319-100', 6940],
    ['A320-200', 6200],
    ['A321-100', null],
    ['A321-200', 5900],
  ]),
  ...family('Airbus', 'A320neo', 'Airbus_A320neo_family', 833, [
    ['A320neo', 6500],
    ['A321neo', 7400],
    ['A321XLR', 8700],
  ]),
  ...family('Airbus', 'A330', 'Airbus_A330', 871, [
    ['A330-200', 13450],
    ['A330-300', 11750],
  ]),
  ...family('Airbus', 'A330neo', 'Airbus_A330neo', null, [['A330-900', 13334]]),
  ...family('Airbus', 'A340', 'Airbus_A340', 872, [['A340-300', 12408]]),
  ...family('Airbus', 'A350', 'Airbus_A350', 903, [
    ['A350-900', 15742],
    ['A350-900ULR', 17964],
    ['A350-1000', 16700],
  ]),
  ...family('Airbus', 'A380', 'Airbus_A380', 903, [['A380-800', 14800]]),
  ...family('Boeing', '717', 'Boeing_717', 811, [['717-200', 2645]]),
  ...family('Boeing', '737 NG', 'Boeing_737_Next_Generation', 837, [
    ['737-700', 5570],
    ['737-800', 5436],
    ['737-900', null],
    ['737-900ER', 5460],
  ]),
  ...family('Boeing', '737 MAX', 'Boeing_737_MAX', null, [
    ['737 MAX 8', 6500],
    ['737 MAX 9', 6100],
  ]),
  ...family('Boeing', '747-400', 'Boeing_747-400', 910, [['747-400', 13490]]),
  ...family('Boeing', '747-8', 'Boeing_747-8', 908, [['747-8I', 14320]]),
  ...family('Boeing', '757', 'Boeing_757', 858, [
    ['757-200', 7250],
    ['757-300', 6295],
  ]),
  ...family('Boeing', '767', 'Boeing_767', 858, [
    ['767-300ER', 11070],
    ['767-400ER', 10415],
  ]),
  ...family('Boeing', '777', 'Boeing_777', 916, [
    ['777-200ER', 13080],
    ['777-200LR', 15843],
    ['777-300ER', 13649],
  ]),
  ...family('Boeing', '787', 'Boeing_787_Dreamliner', 903, [
    ['787-8', 13529],
    ['787-9', 14010],
    ['787-10', 11720],
  ]),
  ...family('ATR', 'ATR 72', 'ATR_72', 510, [['ATR 72-600', 1404]]),
];

const byId = new Map(AIRCRAFT.map((aircraft) => [aircraft.id, aircraft]));

export const aircraftNamed = (id: string) => byId.get(id);

/** "Boeing 787-9", but not "ATR ATR 72-600". */
export const fullName = ({ manufacturer, variant }: Aircraft) =>
  variant.startsWith(manufacturer) ? variant : `${manufacturer} ${variant}`;
