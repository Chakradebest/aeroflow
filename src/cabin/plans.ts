/**
 * How many seats of each class an airline has in a type, how many stand side by side, and how far the rows are
 * apart. The numbers of seats are one real configuration, from the airlines' own pages where those could be
 * read (Delta, Emirates, Air India, Lufthansa, Singapore, Air France, KLM), and otherwise from the Wikipedia
 * tables that data/airlines.ts names, all read on 24 December 2026. ASSETS.md lists the pages.
 * Extra-legroom seats count as Economy.
 *
 * Distances between rows, after an @ in centimeters, are the airlines' published ones. Without an @ the airline
 * publishes none that could be read, and a usual one is used. APPROXIMATE are: the numbers of the rows, the
 * order of rows and kitchens between the doors, and what lies where the airline publishes only a total.
 */
import type { Cabin } from '../ipc';

export interface PlanPart {
  cabin: Cabin;
  seats: number;
  /** Side by side, like [3, 3]. */
  across?: number[] | undefined;
  /** From row to row in meters, as the airline publishes it. */
  pitch?: number | undefined;
}
export interface CabinPlan {
  parts: PlanPart[];
  /** Business Class on short European flights: Economy seats with the middle one kept free. */
  middleFree: boolean;
  /** The source calls the number of Business seats variable. */
  varies: boolean;
}

const CLASSES: Record<string, Cabin> = { F: 'first', J: 'business', W: 'premium', Y: 'economy' };

/** "787-9 J30 W21 Y224:3-3-3@79": type, then seats per class. `~` Economy seats in Business, `?` varies. */
const PLANS: Record<string, string> = {
  KL: `737-700 J20 Y112@76 ~
    737-800 J20@84 Y156@76 ~
    737-900 J20@84 Y162@76 ~
    A321neo J30@81 Y197@75 ~
    A330-200 J18:2-2-2 Y246@79
    A330-300 J30:2-2-2 Y262@79
    A350-900 J34 W26 Y271
    777-200ER J35 W24:2-4-2@97 Y229@79
    777-300ER J35 W24:2-4-2@97 Y322@79
    787-9 J30 W21:2-3-2@97 Y224@79
    787-10 J38 W28:2-3-2@97 Y252@79`,
  AF: `A220-300 Y148
    A318-100 Y131
    A319-100 Y142
    A320-200 Y174
    A321-200 Y200
    A330-200 J36 W21:2-3-2@102 Y167@79
    A350-900 J48 W32:2-4-2@96 Y212@79
    777-200ER J28 W32 Y268@79
    777-300ER F4 J60 W44:2-4-2@96 Y204@79
    787-9 J30 W21:2-3-2 Y228@79`,
  DL: `717-200 F12@94 Y98@78
    737-800 F16@98 Y144@79
    737-900ER F20@94 Y160@78
    757-200 F20@93 Y179@78
    757-300 F24@95 Y210@78
    767-300ER J26 W18:2-2-2@97 Y172@80
    767-400ER J34 W20:2-2-2@97 Y184@80
    A220-100 F12@94 Y97@79
    A220-300 F12@94 Y118@80
    A319-100 F12@91 Y120@78
    A320-200 F16@90 Y141@78
    A321-200 F20@91 Y171@78
    A321neo F20@94 Y174@79
    A330-200 J34 W21:2-3-2@97 Y168@81
    A330-300 J34 W21:2-3-2@97 Y227@80
    A330-900 J29 W28:2-3-2@97 Y224@81
    A350-900 J40 W40:2-4-2@97 Y195@80`,
  AI: `A319-100 J8 Y114
    A320-200 J12@107 Y138@73
    A320neo J8@102 W24:3-3@81 Y132@73
    A321-200 J12@107 Y170@73
    A321neo J12@102 W24:3-3@81 Y152@73
    A350-900 J28@122 W24:2-4-2@97 Y264@79
    A350-1000 J44@112 W32:2-4-2@97 Y282@81
    777-300ER F4 J35:2-3-2@193 Y303:3-3-3@84
    787-8 J20 W25 Y205
    787-9 J30@107 W28:2-3-2@97 Y238@80`,
  SQ: `737 MAX 8 J10 Y144
    777-300ER F4 J48 W28:2-4-2@97 Y184:3-3-3@81
    787-10 J36 Y301:3-3-3
    A350-900 J42 W24:2-4-2@97 Y187:3-3-3@81
    A350-900ULR J67 W94:2-4-2@97
    A380-800 F6:1-1 J78 W44:2-4-2@97 Y343@81`,
  EK: `777-200LR J38:2-2-2 W24:2-4-2@102 Y214
    777-300ER F8 J40 W24:2-4-2@102 Y256
    A350-900 J32@112 W28:2-3-2@99 Y238:3-3-3@80
    A380-800 F14 J76 W56:2-4-2@102 Y338`,
  AA: `737-800 J16 Y156
    737 MAX 8 J16 Y156
    777-200ER J37 W24:2-4-2@97 Y212
    777-300ER F8 J52 W28:2-4-2@97 Y216
    787-8 J20 W28:2-3-2@97 Y186
    787-9 J30 W21:2-3-2@97 Y234
    A319-100 J8 Y120
    A320-200 J12 Y138
    A321-200 J20 Y170
    A321neo J20 Y176
    A321XLR J20:1-1 W12:2-2 Y123`,
  XC: `737-800 Y189
    737 MAX 8 Y189`,
  CD: '737 MAX 9 Y213',
  OR: `737 MAX 8 Y189
    787-8 W25 Y280`,
  BY: `737-800 Y189
    737 MAX 8 Y189
    787-8 W47:2-3-2@97 Y253@81
    787-9 W63:2-3-2@97 Y282@81`,
  '6E': `A320-200 Y180
    A320neo Y180
    A321neo W12:2-2@97 Y208@72
    A321XLR W12:2-2 Y183
    ATR 72-600 Y78`,
  LH: `747-400 J67:2-2-2 W32:2-4-2 Y272
    747-8I F8 J80:2-2-2 W32:2-4-2 Y244
    787-9 J28 W28:2-3-2@99 Y231@79
    A319-100 J20 Y108 ~?
    A320-200 J20 Y138 ~?
    A320neo J20 Y150 ~?
    A321-100 J20 Y170 ~?
    A321-200 J20 Y170 ~?
    A321neo J20 Y185 ~?
    A330-300 J42:2-2-2 W28 Y185
    A340-300 J30:2-2-2 W28 Y221
    A350-900 F4 J38 W24:2-4-2@99 Y201@79
    A350-1000 F4 J49 W35:2-4-2@99 Y212@79
    A380-800 F8 J78:2-2-2 W52 Y371`,
};

const PART = / ([FJWY])(\d+)(?::([\d-]+))?(?:@(\d+))?/g;

function read(line: string): [string, CabinPlan] {
  const first = line.search(PART);
  const parts = [...line.matchAll(PART)].map(([, letter = '', seats, across, pitch]) => ({
    cabin: CLASSES[letter] as Cabin,
    seats: Number(seats),
    across: across?.split('-').map(Number),
    pitch: pitch ? Number(pitch) / 100 : undefined,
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
