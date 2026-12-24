import { Armchair, Check, Footprints, Gauge } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Place } from '../cabin/cabin';
import { CabinCanvas } from '../cabin/cabin-canvas';
import { deckNote } from '../cabin/deck';
import { layoutOf, type Seat, seatById, seatFor } from '../cabin/layout';
import { type Mood, MOODS, SHADES, shadeKind } from '../cabin/look';
import { planOf } from '../cabin/plans';
import { SeatMap } from '../cabin/seat-map';
import { Segmented } from '../components/controls';
import { aircraftNamed, fullName } from '../data/aircraft';
import { AIRLINES } from '../data/airlines';
import { airlineOf, cabinName, edit } from '../flight/draft';
import { Glass } from '../glass/glass';
import { Toolbar } from '../glass/toolbar';
import type { Cabin, SeatWish } from '../ipc';
import { open, setDraft, useDraft, useImmersed, useSession } from '../lib/state';
import { FullscreenButton } from '../shell/fullscreen';

type Way = Place['kind'];

/** Light and blinds stay as they were chosen, in the cabin and in flight. */
export const comfort: { mood: Mood; shades: number } = { mood: 'day', shades: 0 };

export function Comfort({ aircraft, cabin, flying, onChange }: { aircraft: string; cabin?: Cabin | undefined; /** Its light goes with the sun then. */ flying?: boolean; onChange: () => void }) {
  const { label, steps } = SHADES[shadeKind(aircraft, cabin)];
  return (
    <>
      {!flying && <Segmented
        label="Cabin light"
        value={comfort.mood}
        options={(Object.keys(MOODS) as Mood[]).map((value) => ({ value, label: MOODS[value].label }))}
        onChange={(mood) => {
          comfort.mood = mood;
          onChange();
        }}
      />}
      <div className="comfort-shades">
        {label}
        <Segmented
          label={label}
          value={comfort.shades}
          options={steps.map((step, index) => ({ value: index / 2, label: step }))}
          onChange={(shades) => {
            comfort.shades = shades;
            onChange();
          }}
        />
      </div>
    </>
  );
}

export function CabinScreen() {
  const draft = useDraft();
  const immersed = useImmersed();
  const session = useSession();
  const flying = session?.flight ? { session, flight: session.flight } : undefined;
  const [airline, setAirline] = useState(flying?.flight.airline ?? draft.airline);
  const [aircraft, setAircraft] = useState(
    flying?.flight.aircraft.replace(/^(Airbus|Boeing) /, '') ?? draft.aircraft,
  );
  const layout = useMemo(() => layoutOf(airline, aircraft), [airline, aircraft]);
  const pitched = planOf(airline, aircraft)?.parts.some(({ pitch }) => pitch);
  const [seat, setSeat] = useState<Seat | undefined>(
    () =>
      layout &&
      (seatById(layout, flying ? flying.flight.seatNumber : draft.seatNumber) ??
        seatFor(layout, flying?.flight.cabin ?? draft.cabin, flying?.flight.seat ?? draft.seat)),
  );
  const [way, setWay] = useState<Way>('seat');
  const [wish, setWish] = useState<SeatWish | 'any'>('any');
  const [deckIndex, setDeck] = useState(seat?.deck ?? 0);
  const [problem, setProblem] = useState('');
  const [, refresh] = useState(0);
  const deck = layout?.decks[deckIndex];
  const place = useMemo<Place | undefined>(
    () => (way === 'cockpit' ? { kind: 'cockpit' } : way === 'walk' ? { kind: 'walk', deck: deckIndex } : seat && { kind: 'seat', seat }),
    [way, seat, deckIndex],
  );

  const change = (nextAirline: string, wanted: string) => {
    const { fleet } = airlineOf(nextAirline);
    const next = fleet.some((entry) => entry.aircraft === wanted) ? wanted : (fleet[0]?.aircraft ?? '');
    const made = layoutOf(nextAirline, next);
    setAirline(nextAirline);
    setAircraft(next);
    setSeat(made && (seatFor(made, seat?.cabin ?? 'economy', 'window') ?? made.seats[0]));
    setDeck(0);
    setProblem('');
  };
  const choose = (next: Seat) => {
    setSeat(next);
    setDeck(next.deck);
    setWay('seat');
  };
  const rows = deck ? [...new Set(deck.seats.map(({ row }) => row))] : [];
  const jump = (row: number) => {
    const own = deck?.seats.filter((one) => one.row === row && !one.blocked) ?? [];
    const next = own.find(({ kind }) => kind === wish) ?? own.find(({ kind }) => kind === 'window') ?? own[0];
    if (next) choose(next);
  };
  const taken = flying && seat?.id === flying.flight.seatNumber && airline === flying.flight.airline;

  return (
    <div className="cabin-screen">
      {place && (
        <CabinCanvas
          {...{ airline, aircraft, place, flying }}
          mood={comfort.mood}
          shades={comfort.shades}
          aside={immersed ? 0 : 440}
          onPick={choose}
          onProblem={setProblem}
        />
      )}
      <Glass className="cabin-panel">
        <h1>Cabins and seats</h1>
        <div className="cabin-choice">
          <select className="field" aria-label="Airline" value={airline} onChange={(event) => change(event.target.value, aircraft)}>
            {[...AIRLINES]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map(({ code, name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
          </select>
          <select className="field" aria-label="Aircraft" value={aircraft} onChange={(event) => change(airline, event.target.value)}>
            {airlineOf(airline).fleet.map((entry) => {
              const known = aircraftNamed(entry.aircraft);
              return (
                <option key={entry.aircraft} value={entry.aircraft}>
                  {known ? fullName(known) : entry.aircraft}
                </option>
              );
            })}
          </select>
        </div>
        {layout && layout.decks.length > 1 && (
          <Segmented
            label="Deck"
            value={deckIndex}
            options={layout.decks.map(({ name }, value) => ({ value, label: name }))}
            onChange={setDeck}
          />
        )}
        <div className="cabin-choice">
          <Segmented
            label="Kind of seat"
            value={wish}
            options={[
              { value: 'any', label: 'All' },
              { value: 'window', label: 'Window' },
              { value: 'middle', label: 'Middle' },
              { value: 'aisle', label: 'Aisle' },
            ]}
            onChange={setWish}
          />
          <select className="field" aria-label="Row" value={seat?.deck === deckIndex ? seat.row : ''} onChange={(event) => jump(Number(event.target.value))}>
            {seat?.deck !== deckIndex && <option value="">Row</option>}
            {rows.map((row, i) => (
              <option key={row} value={row}>
                Row {row}
                {i === 0 ? ', front' : i === rows.length - 1 ? ', rear' : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="scroll">
          {deck && <SeatMap deck={deck} airline={airline} chosen={seat} wish={wish} onChoose={choose} />}
          <p className="hint">
            One of the airline's real configurations, as of {airlineOf(airline).asOf}. Doors are where the aircraft
            has them. {pitched ? 'Distances between rows are the airline\'s own. ' : 'The airline\'s distances between rows weren\'t found, so usual ones are used. '}
            Row numbers, galleys and the look of seats are approximate.
            {layout?.middleFree && ' In Business Class the middle seat stays free.'}
            {layout?.varies && ' The size of Business Class changes per flight.'}
          </p>
        </div>
      </Glass>
      <Toolbar className="cabin-bar" label="View">
        <button type="button" className="button quiet" aria-pressed={way === 'seat'} onClick={() => setWay('seat')}>
          <Armchair />
          Sit
        </button>
        <button type="button" className="button quiet" aria-pressed={way === 'walk'} onClick={() => setWay('walk')}>
          <Footprints />
          Walk
        </button>
        <button type="button" className="button quiet" aria-pressed={way === 'cockpit'} onClick={() => setWay('cockpit')}>
          <Gauge />
          Cockpit
        </button>
        <Comfort aircraft={aircraft} cabin={place?.kind === 'seat' ? place.seat.cabin : undefined} onChange={() => refresh((n) => n + 1)} />
        <FullscreenButton />
      </Toolbar>
      <Glass className="cabin-facts">
        {way === 'cockpit' ? (
          <>
            <h2>Captain's seat</h2>
            <p className="hint">
              {deckNote(aircraft)} The screens follow your flight. Engine values are simulated, and nothing can be
              operated.
            </p>
          </>
        ) : way === 'walk' ? (
          <>
            <h2>Walk through the cabin</h2>
            <p className="hint">Arrow keys or W A S D to walk, drag to look around, click a seat to sit down.</p>
          </>
        ) : (
          seat && (
            <>
              <h2 className="figure">{seat.id}</h2>
              <p>
                {cabinName(airline, seat.cabin)}, {seat.kind} seat
              </p>
              {session ? (
                <p className="hint">{taken ? 'Your seat on this flight.' : 'You can choose a seat for your next flight.'}</p>
              ) : (
                <button
                  type="button"
                  className="button primary"
                  onClick={() => {
                    setDraft({ ...edit(draft, { airline, aircraft, cabin: seat.cabin, seat: seat.kind }), aircraft, cabin: seat.cabin, seatNumber: seat.id });
                    open('create');
                  }}
                >
                  <Check />
                  Take this seat
                </button>
              )}
            </>
          )
        )}
        {problem && (
          <p className="warning" role="alert">
            {problem}
          </p>
        )}
      </Glass>
    </div>
  );
}
