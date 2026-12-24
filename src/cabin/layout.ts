/**
 * Puts a cabin plan into its fuselage: where every seat, aisle, wall and door is.
 *
 * Everything is in meters from the middle of the aircraft: `x` forward, `y` to the left, and `z` up from
 * the floor of the deck. The aircraft model has the same origin, so a seat knows what is outside its window.
 */
import { lengthOf, modelOf } from '../aircraft/models';
import type { Cabin, SeatWish } from '../ipc';
import { planOf } from './plans';
import SHELLS from './shells.json';

export type ShellName = keyof typeof SHELLS;
export type SeatModel = 'economy' | 'recliner' | 'shellseat' | 'pod' | 'suite';

export interface Seat {
  /** Like "23A". Unique in the aircraft. */
  id: string;
  row: number;
  letter: string;
  cabin: Cabin;
  kind: SeatWish;
  deck: number;
  x: number;
  y: number;
  /** Compared to how the model was made. */
  wide: number;
  /** The model has its window side on the left. This one is the other way around. */
  mirrored: boolean;
  model: SeatModel;
  /** Kept free on short European flights. */
  blocked: boolean;
}

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
export interface Block extends Box {
  kind: 'galley' | 'lavatory' | 'divider' | 'end';
  /** Where its front is: 1 looks forward, -1 backward. */
  facing: 1 | -1;
}
export interface Section extends Box {
  cabin: Cabin;
  rows: [number, number];
  across: number[];
}
export interface Deck {
  name: string;
  shell: ShellName;
  /** Height of the floor above the middle of the aircraft. */
  floor: number;
  /** Ends of the cabin. `front` is the larger one. */
  front: number;
  back: number;
  seats: Seat[];
  sections: Section[];
  blocks: Block[];
  /** Places of the doors, by the middle of their panel. */
  doors: number[];
  /** Where one can walk: aisles, and passages between the doors. */
  free: (Box & { passage?: true })[];
}
export interface Layout {
  decks: Deck[];
  seats: Seat[];
  middleFree: boolean;
  varies: boolean;
}

interface Hull {
  shell: ShellName;
  floor: number;
  /** From the nose to the first door, and from the last seat to the tail. */
  nose: number;
  tail: number;
  economy: number[];
  upper?: { shell: ShellName; floor: number; nose: number; long: number; name: string };
}

const HULLS: [RegExp, Hull][] = [
  [/^atr/, { shell: 'atr', floor: -0.85, nose: 4.4, tail: 4.2, economy: [2, 2] }],
  [/^717/, { shell: '717', floor: -0.75, nose: 4.3, tail: 10.2, economy: [2, 3] }],
  [/^a220/, { shell: 'a220', floor: -0.78, nose: 4.5, tail: 7, economy: [2, 3] }],
  [/^a31|^a32/, { shell: 'a320', floor: -0.78, nose: 4.8, tail: 7.2, economy: [3, 3] }],
  [/^737|^757/, { shell: '737', floor: -0.78, nose: 4.4, tail: 6.9, economy: [3, 3] }],
  [/^767/, { shell: '767', floor: -0.85, nose: 5.6, tail: 9.6, economy: [2, 3, 2] }],
  [/^a33|^a34/, { shell: 'a330', floor: -0.75, nose: 5.6, tail: 10.4, economy: [2, 4, 2] }],
  [/^a35/, { shell: 'a350', floor: -0.75, nose: 5.9, tail: 10.6, economy: [3, 3, 3] }],
  [/^787/, { shell: '787', floor: -0.75, nose: 5.9, tail: 9.6, economy: [3, 3, 3] }],
  [/^777/, { shell: '777', floor: -0.8, nose: 6, tail: 10.6, economy: [3, 4, 3] }],
  [/^747/, { shell: '747', floor: -0.95, nose: 3.4, tail: 12, economy: [3, 4, 3], upper: { shell: '747up', floor: 1.65, nose: 8.6, long: 15, name: 'Upper deck' } }],
  [/^a380/, { shell: 'a380', floor: -1.7, nose: 6.4, tail: 13, economy: [3, 4, 3], upper: { shell: 'a380up', floor: 0.95, nose: 8.4, long: 45, name: 'Upper deck' } }],
];

/** Side by side, where the plan doesn't say otherwise. */
function usual(cabin: Cabin, shell: ShellName, economy: number[]): number[] {
  if (cabin === 'economy') return shell === 'a380up' ? [2, 4, 2] : economy;
  if (!SHELLS[shell].twin) return cabin === 'business' && shell === '747up' ? [2, 2] : [2, 2];
  if (cabin === 'premium') return { a330: [2, 3, 2], '787': [2, 3, 2], '767': [2, 2, 2] }[shell as string] ?? [2, 4, 2];
  return [1, 2, 1];
}

const PITCH = { economy: 0.79, recliner: 0.97, shellseat: 1.5, pod: 1.18, suite: 2.14 };
/** From the middle of the cushion to the front and the back of the space that belongs to a seat. */
const FRONT = { economy: 0.5, recliner: 0.62, shellseat: 0.95, pod: 0.62, suite: 1.08 };
/** How wide each seat was made, with its share of the armrests. */
const WIDTH = { economy: 0.5, recliner: 0.62, shellseat: 0.71, pod: 1.12, suite: 1.42 };
const AISLE = 0.47;

export function wallAt(shell: ShellName, z: number): number {
  const line = SHELLS[shell].wall as number[][];
  const at = Math.max(0, Math.min(line.length - 1.001, z / 0.1));
  const [a, b] = [line[Math.floor(at)]?.[1] ?? 0, line[Math.floor(at) + 1]?.[1] ?? 0];
  return a + (b - a) * (at % 1);
}

const LETTERS: Record<string, string> = {
  '1-1': 'A F', '2-2': 'AC DF', '2-3': 'AC DEF', '3-3': 'ABC DEF', '1-1-1': 'A D K', '1-2-1': 'A DG K',
  '2-2-2': 'AC DG HK', '2-3-2': 'AC DEG HK', '2-4-2': 'AC DEFG HK', '3-3-3': 'ABC DEF HJK', '3-4-3': 'ABC DEFG HJK',
};

/** Where the seats of one row stand, from left to right, and the aisles between them. */
function placeAcross(shell: ShellName, across: number[], model: SeatModel) {
  const total = across.reduce((sum, n) => sum + n, 0);
  const edge = wallAt(shell, 0.6) - 0.07;
  const lanes = across.length - 1;
  const step = Math.min(WIDTH[model] * 1.06, (edge * 2 - lanes * AISLE) / total);
  const letters = (LETTERS[across.join('-')] ?? '').split(' ');
  const places: { y: number; letter: string; kind: SeatWish; mirrored: boolean; block: number }[] = [];
  const blocks: { y0: number; y1: number }[] = [];
  across.forEach((count, block) => {
    const wide = count * step;
    const left =
      block === 0 ? edge : block === across.length - 1 ? wide - edge : wide / 2;
    blocks.push({ y1: left, y0: left - wide });
    for (let i = 0; i < count; i++) {
      const window = (block === 0 && i === 0) || (block === lanes && i === count - 1);
      const aisleLeft = block > 0 && i === 0;
      const aisleRight = block < lanes && i === count - 1;
      places.push({
        y: left - (i + 0.5) * step,
        letter: letters[block]?.[i] ?? '?',
        kind: window ? 'window' : aisleLeft || aisleRight ? 'aisle' : 'middle',
        mirrored: aisleLeft,
        block,
      });
    }
  });
  const aisles = blocks.slice(1).map((next, i) => ({ y1: blocks[i]?.y0 ?? 0, y0: next.y1 }));
  return { places, blocks, aisles, wide: step / WIDTH[model] };
}

interface Part {
  cabin: Cabin;
  seats: number;
  across: number[];
  model: SeatModel;
  middleFree: boolean;
}

const modelFor = (cabin: Cabin, across: number[], twin: boolean, airline: string): SeatModel => {
  if (cabin === 'economy') return 'economy';
  // Extra legroom, but the seats of Economy.
  if (cabin === 'premium') return !twin && across.length === 2 && (across[0] ?? 0) > 2 ? 'economy' : 'recliner';
  if (cabin === 'first') return twin ? 'suite' : 'recliner';
  if (!twin) return across[0] === 1 ? 'pod' : airline === 'SQ' || airline === 'LH' ? 'shellseat' : 'recliner';
  return across[0] === 1 ? 'pod' : 'shellseat';
};

/** In wide cabins, no more rows than this without a door. */
const MOST_ROWS = 17;

function build(
  index: number,
  name: string,
  shell: ShellName,
  floor: number,
  front: number,
  back: number,
  parts: Part[],
  firstRow: number,
): Deck {
  const { panel, twin } = SHELLS[shell];
  const deck: Deck = { name, shell, floor, front, back, seats: [], sections: [], blocks: [], doors: [], free: [] };
  const edge = wallAt(shell, 0.6);
  const all = { y0: -edge + 0.12, y1: edge - 0.12 };

  // Long stretches are split by doors, as evacuation rules ask for.
  const stretches = parts.flatMap((part) => {
    const perRow = part.across.reduce((sum, n) => sum + n, 0) - (part.middleFree ? 2 : 0);
    const rows = Math.ceil(part.seats / perRow);
    const pieces = twin && part.cabin === 'economy' ? Math.ceil(rows / MOST_ROWS) : 1;
    let left = part.seats;
    return Array.from({ length: pieces }, (_, i) => {
      const own = Math.floor(rows / pieces) + (i < rows % pieces ? 1 : 0);
      const seats = i === pieces - 1 ? left : Math.min(left, own * perRow);
      left -= seats;
      return { ...part, rows: own, seats, perRow };
    });
  });

  // First with usual distances. What is left or missing is shared out over Economy.
  const between = (i: number) => {
    if (!twin) return 0.12;
    return panel * 1.5 + (stretches[i + 1]?.cabin === 'economy' ? 1.05 : 0.95);
  };
  const ends = panel + 0.9 + (twin ? panel + 1.5 : panel + 0.95);
  const need = (pitch: number) =>
    ends + stretches.reduce((sum, s, i) => sum + s.rows * (s.cabin === 'economy' ? pitch : PITCH[s.model]) + 0.25 + (i ? between(i - 1) : 0), 0);
  const economyRows = stretches.reduce((sum, s) => sum + (s.cabin === 'economy' ? s.rows : 0), 0);
  const space = front - back;
  let pitch = PITCH.economy;
  if (economyRows) pitch = Math.max(0.71, Math.min(0.84, pitch + (space - need(pitch)) / economyRows));
  // If even that isn't enough, everything moves a little closer together.
  const squeeze = Math.min(1, space / need(pitch));

  let x = front;
  let lately: { y0: number; y1: number }[] = [];
  const passage = () => {
    // Doors are panels of the wall, so they have to match its grid.
    const before = x;
    x = front - Math.ceil((front - x) / panel - 0.05) * panel;
    for (const aisle of lately) deck.free.push({ x1: before + 0.4, x0: x - 0.2, y0: aisle.y0, y1: aisle.y1 });
    deck.doors.push(x - panel / 2);
    deck.free.push({ x1: x, x0: x - panel, ...all, passage: true });
    x -= panel;
  };
  const blocks = (kinds: Block['kind'][], columns: { y0: number; y1: number }[], deep: number, facing: 1 | -1) => {
    columns.forEach(({ y0, y1 }, i) => {
      const outer = { y0: i === columns.length - 1 ? -edge - 0.1 : y0, y1: i === 0 ? edge + 0.1 : y1 };
      deck.blocks.push({ kind: kinds[i] ?? 'lavatory', facing, x1: x, x0: x - deep, ...outer });
    });
  };

  deck.blocks.push({ kind: 'end', facing: -1, x1: front + 0.06, x0: front, y0: -edge - 0.1, y1: edge + 0.1 });
  passage();
  let row = firstRow;
  stretches.forEach((stretch, i) => {
    const { places, blocks: columns, aisles, wide } = placeAcross(shell, stretch.across, stretch.model);
    const lanes = (x1: number, x0: number) => {
      for (const aisle of aisles) deck.free.push({ x1, x0, y0: aisle.y0, y1: aisle.y1 });
    };
    const from = x;
    if (i === 0) {
      blocks(twin ? ['lavatory', 'galley', 'lavatory'] : ['galley', 'lavatory'], columns, 0.9 * squeeze, 1);
      x -= 0.9 * squeeze;
    } else if (twin) {
      const before = deck.sections.at(-1);
      if (before) blocks(['divider', 'divider', 'divider'], placeAcross(shell, before.across, 'economy').blocks, 0.04, 1);
      passage();
      blocks(['lavatory', i % 2 ? 'galley' : 'lavatory', 'lavatory'], columns, 0.95 * squeeze, 1);
      x -= 0.95 * squeeze;
    } else {
      if (stretch.cabin !== stretches[i - 1]?.cabin) blocks(['divider', 'divider'], columns, 0.04, 1);
      x -= 0.12;
    }
    const step = (stretch.cabin === 'economy' ? pitch : PITCH[stretch.model]) * squeeze;
    const top = x;
    const firstOwn = row;
    let left = stretch.seats;
    for (let r = 0; r < stretch.rows; r++) {
      if (row === 13) row++;
      const middle = x - FRONT[stretch.model] * squeeze - 0.08;
      // A last row that isn't full keeps its seats at the windows.
      const short = left < stretch.perRow;
      const usable = places.filter((place) => !(stretch.middleFree && place.kind === 'middle'));
      const taken = short ? new Set(fill(usable, left)) : undefined;
      for (const place of places) {
        const blocked = stretch.middleFree && place.kind === 'middle';
        if (taken && !blocked && !taken.has(place)) continue;
        if (taken && blocked && ![...taken].some((other) => other.block === place.block)) continue;
        if (!blocked) left--;
        deck.seats.push({
          id: `${row}${place.letter}`, row, letter: place.letter, cabin: stretch.cabin, kind: place.kind,
          deck: index, x: middle, y: place.y, wide, mirrored: place.mirrored, model: stretch.model, blocked,
        });
      }
      row++;
      x -= step;
    }
    x -= 0.12;
    deck.sections.push({ cabin: stretch.cabin, rows: [firstOwn, row - 1], across: stretch.across, x1: top, x0: x, ...all });
    lanes(from + 0.01, x - 0.2);
    lately = aisles;
  });
  // The last door, and the kitchen behind it.
  passage();
  const [y0, y1] = [-edge - 0.1, edge + 0.1];
  deck.blocks.push({ kind: 'galley', facing: 1, x1: x, x0: x - 0.9, y0, y1 });
  deck.back = Math.min(back, x - 0.9);
  return deck;
}

/** From the windows inward. */
function fill<T extends { kind: SeatWish }>(places: T[], count: number): T[] {
  const order: T[] = [];
  const rest = [...places];
  while (rest.length) {
    const [a, b] = [rest.shift(), rest.pop()];
    if (a) order.push(a);
    if (b) order.push(b);
  }
  return order.slice(0, count);
}

const made = new Map<string, Layout | undefined>();

export function layoutOf(airline: string, aircraft: string): Layout | undefined {
  const key = `${airline} ${aircraft}`;
  if (!made.has(key)) made.set(key, arrange(airline, aircraft));
  return made.get(key);
}

function arrange(airline: string, aircraft: string): Layout | undefined {
  const plan = planOf(airline, aircraft);
  const file = modelOf(aircraft);
  const hull = HULLS.find(([name]) => name.test(file))?.[1];
  if (!plan || !hull) return undefined;
  const half = lengthOf(aircraft) / 2;
  const { upper } = hull;

  const main: Part[] = [];
  const above: Part[] = [];
  for (const { cabin, seats, across: said } of plan.parts) {
    const goes = (target: Part[], shell: ShellName, count: number, given = said) => {
      if (count <= 0) return;
      const middleFree = plan.middleFree && cabin === 'business';
      const across = middleFree ? hull.economy : (given ?? usual(cabin, shell, hull.economy));
      const model = middleFree ? 'economy' : modelFor(cabin, across, SHELLS[shell].twin, airline);
      target.push({ cabin, seats: count, across, model, middleFree });
    };
    if (upper?.shell === 'a380up' && (cabin === 'first' || cabin === 'business')) goes(above, upper.shell, seats);
    else if (upper?.shell === '747up' && cabin === 'business') {
      // Part of Business Class sits upstairs, as many as fit.
      const upstairs = file === '747-8i' ? 32 : 22;
      goes(main, hull.shell, seats - upstairs);
      goes(above, upper.shell, upstairs, [2, 2]);
    } else goes(main, hull.shell, seats);
  }

  const decks: Deck[] = [];
  const long = file === '747-8i' ? 21 : (upper?.long ?? 0);
  decks.push(build(0, upper ? 'Main deck' : 'Cabin', hull.shell, hull.floor, half - hull.nose, hull.tail - half, main, 1));
  if (upper && above.length) {
    const last = decks[0]?.seats.at(-1)?.row ?? 0;
    const start = half - upper.nose;
    decks.push(build(1, upper.name, upper.shell, upper.floor, start, start - long, above, Math.ceil((last + 1) / 10) * 10 + 1));
  }
  return { decks, seats: decks.flatMap((deck) => deck.seats), middleFree: plan.middleFree, varies: plan.varies };
}

/** The first good seat of this kind: not in the first row, and by the wing for a view of it. */
export function seatFor(layout: Layout, cabin: Cabin, wish: SeatWish): Seat | undefined {
  const own = layout.seats.filter((seat) => seat.cabin === cabin && !seat.blocked);
  const fitting = own.filter(({ kind }) => kind === wish);
  const choice = fitting.length ? fitting : own;
  return choice[Math.floor(choice.length * 0.3)];
}

export const seatById = (layout: Layout | undefined, id: string | null | undefined) =>
  layout?.seats.find((seat) => seat.id === id);

/** Whether someone of normal width can stand here. Aisles overlap a little, passages keep off their walls. */
export const canStand = (deck: Deck, x: number, y: number, r = 0.13) =>
  deck.free.some((box) => {
    const end = box.passage ? r : -0.2;
    return x > box.x0 + end && x < box.x1 - end && y > box.y0 + r && y < box.y1 - r;
  });

/** One step, sliding along whatever is in the way. */
export function step(deck: Deck, from: { x: number; y: number }, dx: number, dy: number) {
  if (canStand(deck, from.x + dx, from.y + dy)) return { x: from.x + dx, y: from.y + dy };
  if (canStand(deck, from.x + dx, from.y)) return { x: from.x + dx, y: from.y };
  if (canStand(deck, from.x, from.y + dy)) return { x: from.x, y: from.y + dy };
  return from;
}

/** Where the eyes of someone in this seat are, above the floor of the deck. */
const EYES: Record<SeatModel, [number, number, number]> = {
  economy: [-0.06, 0, 1.17], recliner: [-0.08, 0, 1.17], shellseat: [-0.12, 0, 1.15],
  pod: [-0.2, -0.13, 1.14], suite: [-0.48, -0.06, 1.2],
};
export function eyeOf(seat: Seat): { x: number; y: number; z: number } {
  const [x, y, z] = EYES[seat.model];
  return { x: seat.x + x, y: seat.y + (seat.mirrored ? -y : y) * seat.wide, z };
}
