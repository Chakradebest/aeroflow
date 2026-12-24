import { type KeyboardEvent, useEffect, useMemo, useRef } from 'react';
import { cabinName } from '../flight/draft';
import type { SeatWish } from '../ipc';
import type { Deck, Seat } from './layout';
import SHELLS from './shells.json';

/** Meters to units of the drawing. Rows are drawn a little closer than they are. */
const ACROSS = 52;
const ALONG = 40;
const WORDS: Record<SeatWish, string> = { window: 'window', middle: 'middle', aisle: 'aisle' };

/** One deck from above, nose up. Seats can be chosen by mouse, or with the arrow keys. */
export function SeatMap({
  deck,
  airline,
  chosen,
  wish,
  onChoose,
}: {
  deck: Deck;
  airline: string;
  chosen: Seat | undefined;
  /** The others step back. */
  wish: SeatWish | 'any';
  onChoose: (seat: Seat) => void;
}) {
  const place = useRef<SVGSVGElement>(null);
  const half = SHELLS[deck.shell].width / 2 + 0.25;
  const size = { w: half * 2 * ACROSS, h: (deck.front - deck.back + 1) * ALONG };
  const at = (x: number, y: number) => [(half - y) * ACROSS, (deck.front - x + 0.4) * ALONG] as const;
  const rows = useMemo(() => {
    const found = new Map<number, Seat[]>();
    for (const seat of deck.seats) found.set(seat.row, [...(found.get(seat.row) ?? []), seat]);
    return found;
  }, [deck]);
  const own = chosen && deck.seats.includes(chosen) ? chosen : deck.seats.find(({ blocked }) => !blocked);

  // Keeps the chosen seat in sight, also when it was chosen in the picture.
  useEffect(() => {
    place.current?.querySelector(`[data-seat="${chosen?.id}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [chosen]);

  const move = (event: KeyboardEvent, seat: Seat) => {
    const { key } = event;
    if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      return onChoose(seat);
    }
    const open = deck.seats.filter(({ blocked }) => !blocked);
    let next: Seat | undefined;
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      const line = open.filter(({ row }) => row === seat.row);
      next = line[line.indexOf(seat) + (key === 'ArrowLeft' ? -1 : 1)];
    } else if (key === 'ArrowUp' || key === 'ArrowDown') {
      const ahead = key === 'ArrowUp';
      const beyond = open.filter(({ x }) => (ahead ? x > seat.x + 0.1 : x < seat.x - 0.1));
      const far = (other: Seat) => Math.abs(other.x - seat.x) * 10 + Math.abs(other.y - seat.y);
      next = beyond.sort((a, b) => far(a) - far(b))[0];
    } else return;
    event.preventDefault();
    event.stopPropagation();
    if (!next) return;
    onChoose(next);
    place.current?.querySelector<SVGElement>(`[data-seat="${next.id}"]`)?.focus();
  };

  return (
    <svg
      ref={place}
      className="seat-map"
      viewBox={`0 0 ${size.w} ${size.h}`}
      style={{ aspectRatio: `${size.w} / ${size.h}` }}
      role="grid"
      aria-label={`Seat map, ${deck.name.toLowerCase()}`}
    >
      <rect className="hull" x="4" y="4" width={size.w - 8} height={size.h - 8} rx={half * 22} />
      {deck.doors.map((x) => {
        const [, y] = at(x, 0);
        return (
          <g key={x} className="exit">
            <rect x="2" y={y - 13} width="6" height="26" rx="3" />
            <rect x={size.w - 8} y={y - 13} width="6" height="26" rx="3" />
          </g>
        );
      })}
      {deck.blocks.map((block) => {
        const edge = half - 0.33;
        const [x, y] = at(block.x1, Math.min(edge, block.y1));
        const [x2, low] = at(block.x0, Math.max(-edge, block.y0));
        // Room for the name of the class below it.
        const y2 = low - y > 20 ? low - 9 : low;
        return (
          <g key={`${block.x0} ${block.y0}`} className="block">
            <rect x={x} y={y} width={x2 - x} height={Math.max(2, y2 - y)} rx={Math.min(6, (y2 - y) / 2)} />
            {y2 - y > 20 && (
              <text x={(x + x2) / 2} y={(y + y2) / 2 + 1}>
                {block.kind === 'galley' ? 'Galley' : 'WC'}
              </text>
            )}
          </g>
        );
      })}
      {deck.sections.map((section, i) => {
        const same = deck.sections[i - 1]?.cabin === section.cabin;
        const [, y] = at(section.x1, 0);
        return (
          !same && (
            <text key={section.x1} className="section" x={size.w / 2} y={y + 4}>
              {cabinName(airline, section.cabin)}
            </text>
          )
        );
      })}
      {[...rows].map(([row, seats]) => (
        // biome-ignore lint/a11y/useSemanticElements: a drawing has no table rows.
        <g key={row} role="row" aria-label={`Row ${row}`}>
          {seats.map((seat) => {
            const [x, y] = at(seat.x, seat.y);
            const wide = seat.model === 'economy' ? 21 : seat.model === 'recliner' ? 26 : 32;
            const deep = seat.model === 'economy' ? 22 : seat.model === 'recliner' ? 27 : 33;
            const w = wide * Math.min(1, seat.wide);
            return (
              // biome-ignore lint/a11y/useSemanticElements: as above.
              <g
                key={seat.id}
                role="gridcell"
                data-seat={seat.id}
                data-far={wish !== 'any' && seat.kind !== wish}
                className="seat"
                aria-selected={seat === chosen}
                aria-disabled={seat.blocked}
                aria-label={seat.blocked ? `${seat.id}, kept free` : `${seat.id}, ${WORDS[seat.kind]}, ${cabinName(airline, seat.cabin)}`}
                tabIndex={seat === own ? 0 : -1}
                onClick={() => !seat.blocked && onChoose(seat)}
                onKeyDown={(event) => move(event, seat)}
              >
                <rect x={x - w / 2} y={y - deep / 2} width={w} height={deep} rx="6" />
                <text x={x} y={y + 4}>
                  {seat.blocked ? '' : seat.letter}
                </text>
              </g>
            );
          })}
          <text className="row-number" {...numberPlace(deck, seats, at)}>
            {row}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** Row numbers stand in the first aisle. */
function numberPlace(deck: Deck, seats: Seat[], at: (x: number, y: number) => readonly [number, number]) {
  const first = seats[0] as Seat;
  const aisle = deck.free.find((box) => !box.passage && first.x > box.x0 && first.x < box.x1);
  const [x, y] = at(first.x, aisle ? (aisle.y0 + aisle.y1) / 2 : 0);
  return { x, y: y + 4 };
}
