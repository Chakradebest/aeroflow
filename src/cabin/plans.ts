/**
 * How many seats of each class an airline has in a type. The numbers are one real configuration from the
 * same Wikipedia tables as the fleets in data/airlines.ts, read on 24 December 2026: the most common one
 * where the source says so. Extra-legroom seats count as Economy.
 *
 * What the source doesn't give, and is therefore APPROXIMATE: how many seats stand side by side (the usual
 * number for this class and type, or as given here after a colon), the order of the rows, their numbers,
 * and where galleys, lavatories and doors are.
 */
import type { Cabin } from '../ipc';

export interface PlanPart {
  cabin: Cabin;
  seats: number;
  /** Side by side, like [3, 3]. */
  across?: number[] | undefined;
}
export interface CabinPlan {
  parts: PlanPart[];
  /** Business Class on short European flights: Economy seats with the middle one kept free. */
  middleFree: boolean;
  /** The source calls the number of Business seats variable. */
  varies: boolean;
}

const CLASSES: Record<string, Cabin> = { F: 'first', J: 'business', W: 'premium', Y: 'economy' };

/** "787-9 J30 W21 Y224:3-3-3": type, then seats per class. `~` Economy seats in Business, `?` varies. */
const PLANS: Record<string, string> = {
  KL: `737-700 J20 Y112 ~
    737-800 J20 Y156 ~
    737-900 J20 Y162 ~
    A321neo J30 Y197 ~
    A330-200 J18:2-2-2 Y246
    A330-300 J30:2-2-2 Y262
    A350-900 J34 W26 Y271
    777-200ER J35 W24 Y229
    777-300ER J35 W24 Y322
    787-9 J30 W21 Y224
    787-10 J38 W28 Y252`,
  AF: `A220-300 Y148
    A318-100 Y131
    A319-100 Y142
    A320-200 Y174
    A321-200 Y200
    A330-200 J36:2-2-2 W21 Y167
    A350-900 J48 W32 Y212
    777-200ER J28 W32 Y268
    777-300ER F4 J60 W44 Y204
    787-9 J30 W21 Y228`,
  DL: `717-200 F12 Y98
    737-800 F16 Y144
    737-900ER F20 Y160
    757-200 F20 Y179
    757-300 F24 Y210
    767-300ER J26 W18 Y172
    767-400ER J34 W20 Y184
    A220-100 F12 Y97
    A220-300 F12 Y118
    A319-100 F12 Y120
    A320-200 F16 Y141
    A321-200 F20 Y171
    A321neo J16 W12 Y120
    A330-200 J34 W21 Y168
    A330-300 J34 W21 Y227
    A330-900 J29 W28 Y224
    A350-900 J40 W40 Y195`,
  AI: `A319-100 J8 Y114
    A320-200 J12 Y138
    A320neo J8 W24:3-3 Y132
    A321-200 J12 Y170
    A321neo J12 W24:3-3 Y152
    A350-900 J28 W24 Y264
    A350-1000 J44 W32 Y282
    777-300ER F4 J35:2-3-2 Y303:3-3-3
    787-8 J20 W25 Y205
    787-9 J30 W21 Y248`,
  SQ: `737 MAX 8 J10 Y144
    777-300ER F4 J48 W28 Y184:3-3-3
    787-10 J36 Y301
    A350-900 J42 W24 Y187
    A350-900ULR J67 W94
    A380-800 F6:1-1 J78 W44 Y343`,
  EK: `777-200LR J38:2-2-2 W24 Y214
    777-300ER F8 J40 W24 Y256
    A350-900 J32 W28 Y238
    A380-800 F14 J76 W56 Y338`,
  AA: `737-800 J16 Y156
    737 MAX 8 J16 Y156
    777-200ER J37 W24 Y212
    777-300ER F8 J52 W28 Y216
    787-8 J20 W28 Y186
    787-9 J30 W21 Y234
    A319-100 J8 Y120
    A320-200 J12 Y138
    A321-200 J20 Y170
    A321neo J20 Y176
    A321XLR J20:1-1 W12 Y123`,
  XC: `737-800 Y189
    737 MAX 8 Y189`,
  CD: '737 MAX 9 Y213',
  OR: `737 MAX 8 Y189
    787-8 W25 Y280`,
  BY: `737-800 Y189
    737 MAX 8 Y189
    787-8 W47 Y253
    787-9 W63 Y282`,
  '6E': `A320-200 Y180
    A320neo Y180
    A321neo W12 Y208
    A321XLR W12 Y183
    ATR 72-600 Y78`,
  LH: `747-400 J67:2-2-2 W32 Y272
    747-8I F8 J80:2-2-2 W32 Y244
    787-9 J28 W28 Y231
    A319-100 J20 Y108 ~?
    A320-200 J20 Y138 ~?
    A320neo J20 Y150 ~?
    A321-100 J20 Y170 ~?
    A321-200 J20 Y170 ~?
    A321neo J20 Y185 ~?
    A330-300 J42:2-2-2 W28 Y185
    A340-300 J30:2-2-2 W28 Y225
    A350-900 F4 J38 W24 Y201
    A350-1000 F4 J49 W35 Y212
    A380-800 F8 J78:2-2-2 W52 Y371`,
};

const PART = / ([FJWY])(\d+)(?::([\d-]+))?/g;

function read(line: string): [string, CabinPlan] {
  const first = line.search(PART);
  const parts = [...line.matchAll(PART)].map(([, letter = '', seats, across]) => ({
    cabin: CLASSES[letter] as Cabin,
    seats: Number(seats),
    across: across?.split('-').map(Number),
  }));
  return [line.slice(0, first), { parts, middleFree: line.includes('~'), varies: line.includes('?') }];
}

const KNOWN = Object.fromEntries(
  Object.entries(PLANS).map(([airline, lines]) => [
    airline,
    Object.fromEntries(lines.split('\n').map((line) => read(line.trim()))),
  ]),
) as Record<string, Record<string, CabinPlan>>;

/** `aircraft` with or without its maker: "Boeing 787-9" or "787-9". */
export const planOf = (airline: string, aircraft: string): CabinPlan | undefined =>
  KNOWN[airline]?.[aircraft.replace(/^(Airbus|Boeing) /, '')];
