/**
 * Puts a cabin plan into its fuselage: where every seat, aisle, wall and door is.
 *
 * Everything is in meters from the middle of the aircraft: `x` forward, `y` to the left, and `z` up from
 * the floor of the deck. The aircraft model has the same origin, so a seat knows what is outside its window.
 */
import { modelOf } from '../aircraft/models';
import type { Cabin, SeatWish } from '../ipc';
import { type DeckPlan, hullOf } from './hulls';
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

/** Side by side, where the plan doesn't say otherwise. */
function usual(cabin: Cabin, shell: ShellName, economy: number[]): number[] {
  if (cabin === 'economy') return shell === 'a380up' ? [2, 4, 2] : economy;
  if (!SHELLS[shell].twin) return cabin === 'business' && shell === '747up' ? [2, 2] : [2, 2];
  if (cabin === 'premium') return { a330: [2, 3, 2], '787': [2, 3, 2], '767': [2, 2, 2] }[shell as string] ?? [2, 4, 2];
  return [1, 2, 1];
}

/** From row to row, where the airline publishes nothing. */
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
  pitch?: number | undefined;
}

const modelFor = (cabin: Cabin, across: number[], twin: boolean, airline: string): SeatModel => {
  if (cabin === 'economy') return 'economy';
  // Extra legroom, but the seats of Economy.
  if (cabin === 'premium') return !twin && across.length === 2 && (across[0] ?? 0) > 2 ? 'economy' : 'recliner';
  if (cabin === 'first') return twin ? 'suite' : 'recliner';
  if (!twin) return across[0] === 1 ? 'pod' : airline === 'SQ' || airline === 'LH' ? 'shellseat' : 'recliner';
  return across[0] === 1 ? 'pod' : 'shellseat';
};

interface Rows {
  part: number;
  zone: number;
  rows: number;
  x: number;
  pitch: number;
  /** Behind a wall that divides two classes. */
  divided: boolean;
}

/**
 * Fills the zones between the doors with rows, class after class. Nothing if they don't fit.
 * `kitchen`: how deep the galleys and lavatories at the start of each zone are.
 */
function fillZones(zones: { x1: number; x0: number }[], parts: (Part & { perRow: number })[], twin: boolean, kitchen: number, ease: number, tight: number): Rows[] | undefined {
  const out: Rows[] = [];
  let zone = 0;
  const begins = (i: number) => (zones[i]?.x1 ?? 0) - (i === 0 || twin ? kitchen : Math.min(kitchen, 0.12));
  let x = begins(0);
  for (const [index, part] of parts.entries()) {
    const usual = PITCH[part.model];
    // Published distances are kept as long as possible. Others may give way a little.
    const pitch = part.pitch ? part.pitch * tight : (part.cabin === 'economy' ? usual * ease : usual) * tight;
    let left = Math.ceil(part.seats / part.perRow);
    let divided = false;
    if (index && out.at(-1)?.zone === zone) {
      const gap = twin ? 0.62 : 0.2;
      if (x - gap - pitch < (zones[zone]?.x0 ?? 0)) x = -1e9;
      else {
        x -= gap;
        divided = true;
      }
    }
    while (left > 0) {
      const end = zones[zone]?.x0;
      if (end === undefined) return undefined;
      const fit = Math.min(left, Math.floor((x - end - 0.1) / pitch));
      if (fit > 0) {
        out.push({ part: index, zone, rows: fit, x, pitch, divided });
        x -= fit * pitch;
        left -= fit;
      }
      if (left > 0) {
        zone++;
        if (!zones[zone]) return undefined;
        x = begins(zone);
        divided = false;
      }
    }
  }
  return out;
}

function build(index: number, name: string, plan: DeckPlan, half: number, parts: Part[], firstRow: number): Deck {
  const { shell, floor } = plan;
  const { panel, twin } = SHELLS[shell];
  const at = (behind: number) => half - behind;
  const early = plan.from !== undefined && plan.from < (plan.doors[0] ?? 0) - 2;
  const front = early ? at(plan.from as number) : at(plan.doors[0] ?? 0) + panel / 2;
  // Doors are panels of the wall, so they have to match its grid.
  const snapped = plan.doors.map((door) => front - (Math.max(0, Math.round((front - at(door)) / panel - 0.5)) + 0.5) * panel);
  const end = plan.to === undefined ? undefined : at(plan.to);
  const zones: { x1: number; x0: number }[] = [];
  let top = front;
  for (const door of snapped) {
    if (top - (door + panel / 2) > 0.5) zones.push({ x1: top, x0: door + panel / 2 });
    top = door - panel / 2;
  }
  if (end !== undefined) zones.push({ x1: top, x0: end });

  const own = parts.map((part) => ({ ...part, perRow: part.across.reduce((sum, n) => sum + n, 0) - (part.middleFree ? 2 : 0) }));
  // The first arrangement that fits, from roomy to tight.
  const kitchens = twin ? [2.1, 1.5, 0.95, 0.6, 0.3] : [1.5, 0.95, 0.6, 0.3];
  let rows: Rows[] | undefined;
  let kitchen = 0;
  search: for (const tight of [1, 0.97, 0.94, 0.9, 0.86, 0.82, 0.78, 0.74, 0.7])
    for (kitchen of kitchens)
      for (const ease of tight === 1 ? [1.02, 1, 0.98, 0.96, 0.94, 0.92] : [0.96, 0.92]) {
        rows = fillZones(zones, own, twin, kitchen, ease, tight);
        if (rows) break search;
      }
  if (!rows) {
    // The plan needs more room than the doors leave. Rows then run on behind the last door.
    kitchen = 0.6;
    zones.push({ x1: top, x0: top - 40 });
    rows = fillZones(zones, own, twin, kitchen, 0.92, 0.82) ?? [];
  }

  const deck: Deck = { name, shell, floor, front, back: front, seats: [], sections: [], blocks: [], doors: snapped, free: [] };
  const edge = wallAt(shell, 0.6);
  const all = { y0: -edge + 0.12, y1: edge - 0.12 };
  const blocks = (kinds: Block['kind'][], columns: { y0: number; y1: number }[], x1: number, x0: number, facing: 1 | -1) => {
    columns.forEach(({ y0, y1 }, i) => {
      const outer = { y0: i === columns.length - 1 ? -edge - 0.1 : y0, y1: i === 0 ? edge + 0.1 : y1 };
      deck.blocks.push({ kind: kinds[i] ?? 'lavatory', facing, x1, x0, ...outer });
    });
  };
  deck.blocks.push({ kind: 'end', facing: -1, x1: front + 0.06, x0: front, y0: -edge - 0.1, y1: edge + 0.1 });
  for (const door of snapped) deck.free.push({ x1: door + panel / 2, x0: door - panel / 2, ...all, passage: true });

  let row = firstRow;
  const left = own.map(({ seats }) => seats);
  rows.forEach((run, i) => {
    const part = own[run.part];
    const zone = zones[run.zone];
    if (!part || !zone) return;
    const { places, blocks: columns, aisles, wide } = placeAcross(shell, part.across, part.model);
    const { pitch } = run;
    const lanes = (x1: number, x0: number) => {
      for (const aisle of aisles) deck.free.push({ x1, x0, y0: aisle.y0, y1: aisle.y1 });
    };
    const starts = rows[i - 1]?.zone !== run.zone;
    if (starts && zone.x1 - run.x > 0.25) {
      const kinds: Block['kind'][] = twin ? ['lavatory', run.zone % 2 ? 'lavatory' : 'galley', 'lavatory'] : ['galley', 'lavatory'];
      blocks(kinds, columns, zone.x1, run.x, 1);
    }
    if (run.divided) {
      blocks(['divider', 'divider', 'divider'], columns, run.x + 0.1, run.x + 0.06, 1);
      // Aisles may shift from class to class. In front of the divider one can step across.
      if (twin) deck.free.push({ x1: run.x + 0.6, x0: run.x + 0.11, ...all, passage: true });
    }
    lanes(starts ? zone.x1 + 0.01 : (rows[i - 1]?.x ?? 0) - (rows[i - 1]?.rows ?? 0) * (rows[i - 1]?.pitch ?? 0) + 0.3, run.x - run.rows * pitch - 0.05);
    let x = run.x;
    const firstOwn = row;
    for (let r = 0; r < run.rows; r++) {
      if (row === 13) row++;
      const middle = x - Math.min(FRONT[part.model], pitch * 0.62) - 0.08;
      // A last row that isn't full keeps its seats at the windows.
      const short = (left[run.part] ?? 0) < part.perRow;
      const usable = places.filter((place) => !(part.middleFree && place.kind === 'middle'));
      const taken = short ? new Set(fill(usable, left[run.part] ?? 0)) : undefined;
      for (const place of places) {
        const blocked = part.middleFree && place.kind === 'middle';
        if (taken && !blocked && !taken.has(place)) continue;
        if (taken && blocked && ![...taken].some((other) => other.block === place.block)) continue;
        if (!blocked) left[run.part] = (left[run.part] ?? 0) - 1;
        deck.seats.push({
          id: `${row}${place.letter}`, row, letter: place.letter, cabin: part.cabin, kind: place.kind,
          deck: index, x: middle, y: place.y, wide, mirrored: place.mirrored, model: part.model, blocked,
        });
      }
      row++;
      x -= pitch;
    }
    deck.sections.push({ cabin: part.cabin, rows: [firstOwn, row - 1], across: part.across, x1: run.x, x0: x, ...all });
    // What is left before the next door: a galley if there is room for one, or else open floor.
    if (rows[i + 1]?.zone === run.zone) return;
    const rest = x - 0.12 - zone.x0;
    if (rest > 0.7 && zone.x0 > top - 39) {
      const deep = Math.min(rest, 2.2);
      blocks(twin ? ['lavatory', 'galley', 'lavatory'] : ['lavatory', 'galley'], columns, zone.x0 + deep, zone.x0 + 0.02, -1);
    }
    lanes(x + 0.05, zone.x0 > top - 39 ? zone.x0 - 0.01 : x - 0.2);
  });
  // Between doors with no seats left to place, there is open floor.
  const used = new Set(rows.map(({ zone }) => zone));
  zones.forEach(({ x1, x0 }, i) => {
    if (!used.has(i) && x0 > top - 39) deck.free.push({ x1: x1 + 0.3, x0: x0 - 0.3, ...all, passage: true });
  });
  // The kitchen behind the last door, or the end of the cabin.
  const last = rows.at(-1);
  const until = last ? last.x - last.rows * last.pitch - 0.2 : front;
  const back = Math.min(end ?? top, until);
  if (end === undefined) deck.blocks.push({ kind: 'galley', facing: 1, x1: back, x0: back - 0.9, y0: -edge - 0.1, y1: edge + 0.1 });
  deck.back = end === undefined ? back - 0.9 : back;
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
  const hull = hullOf(file);
  if (!plan || !hull) return undefined;
  const half = hull.long / 2;
  const { upper } = hull;

  const main: Part[] = [];
  const above: Part[] = [];
  for (const { cabin, seats, across: said, pitch } of plan.parts) {
    const goes = (target: Part[], shell: ShellName, count: number, given = said) => {
      if (count <= 0) return;
      const middleFree = plan.middleFree && cabin === 'business';
      const across = middleFree ? hull.economy : (given ?? usual(cabin, shell, hull.economy));
      const model = middleFree ? 'economy' : modelFor(cabin, across, SHELLS[shell].twin, airline);
      target.push({ cabin, seats: count, across, model, middleFree, pitch });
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
  decks.push(build(0, upper ? 'Main deck' : 'Cabin', hull, half, main, 1));
  if (upper && above.length) {
    const last = decks[0]?.seats.at(-1)?.row ?? 0;
    decks.push(build(1, upper.name ?? 'Upper deck', upper, half, above, Math.ceil((last + 1) / 10) * 10 + 1));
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
