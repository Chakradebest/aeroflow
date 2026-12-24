import { ArrowLeftRight, Dices, Ticket } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AirportField, toPlace } from '../components/airport-field';
import { Segmented, Setting, Slider, Switch } from '../components/controls';
import { aircraftNamed, fullName } from '../data/aircraft';
import { AIRLINES } from '../data/airlines';
import { type Airport, loadAirports } from '../data/airports';
import { departuresFor } from '../flight/departures';
import {
  airlineOf,
  cabinName,
  type Draft,
  edit,
  entryOf,
  flightOf,
  kmOf,
  planOf,
  reaches,
  seatOf,
  SEATS,
  surprise,
} from '../flight/draft';
import { realSeconds } from '../flight/route';
import { Glass } from '../glass/glass';
import type { SeatWish } from '../ipc';
import { change as saveFavorites, open, setDraft, useDraft, usePreferences, useSession } from '../lib/state';
import { duration, planSeconds, timeOfDay } from '../lib/time';
import { useNow } from '../lib/use-now';
import { Boarding } from './boarding';
import { SoundChoice } from '../sound/sound-choice';
import { PlanPicker } from './plan-picker';

export function CreateScreen() {
  const session = useSession();
  const draft = useDraft();
  const [boarding, setBoarding] = useState(false);
  const { flightSound } = usePreferences();
  if (session)
    return (
      <div className="centered">
        <Glass className="notice">
          <h1>You're already in the air</h1>
          <p>Land or end the flight in progress before you plan another.</p>
          <button type="button" className="button primary" onClick={() => open('flight')}>
            Back to your flight
          </button>
        </Glass>
      </div>
    );
  const flight = flightOf(draft, flightSound);
  if (boarding && flight)
    return (
      <Boarding
        flight={flight}
        plan={planOf(draft)}
        task={draft.task}
        onBack={() => setBoarding(false)}
      />
    );
  return <Form draft={draft} onDone={() => setBoarding(true)} />;
}

const km = (distance: number) => `${Math.round(distance).toLocaleString()} km`;

/** Routes that were marked, one click away. */
function Favorites({ draft, onChoose }: { draft: Draft; onChoose: (changes: Partial<Draft>) => void }) {
  const { favoriteRoutes, favoriteAircraft } = usePreferences();
  const { from, to, aircraft } = draft;
  const route = from && to && from.code !== to.code ? `${from.code}-${to.code}` : '';
  const flip = (list: string[], one: string) => (list.includes(one) ? list.filter((other) => other !== one) : [...list, one]);
  const go = async (saved: string) => {
    const [a, b] = saved.split('-');
    const airports = await loadAirports();
    const [start, end] = [a, b].map((code) => airports.find((airport) => airport.code === code));
    if (start && end) onChoose({ from: toPlace(start), to: toPlace(end) });
  };
  const flyers = (id: string) => AIRLINES.find(({ code, fleet }) => code === draft.airline && fleet.some((one) => one.aircraft === id)) ?? AIRLINES.find(({ fleet }) => fleet.some((one) => one.aircraft === id));
  return (
    <div className="favorites">
      {favoriteRoutes.map((saved) => (
        <button key={saved} type="button" className="button quiet" aria-pressed={saved === route} onClick={() => void go(saved)}>
          {saved.replace('-', ' – ')}
        </button>
      ))}
      {favoriteAircraft.map((id) => {
        const known = aircraftNamed(id);
        return known && (
          <button key={id} type="button" className="button quiet" aria-pressed={id === aircraft} onClick={() => onChoose({ airline: flyers(id)?.code ?? draft.airline, aircraft: id })}>
            {fullName(known)}
          </button>
        );
      })}
      {route && (
        <button type="button" className="link" onClick={() => saveFavorites({ favoriteRoutes: flip(favoriteRoutes, route) })}>
          {favoriteRoutes.includes(route) ? 'Forget this route' : 'Save this route'}
        </button>
      )}
      {(route || favoriteAircraft.length > 0) && (
        <button type="button" className="link" onClick={() => saveFavorites({ favoriteAircraft: flip(favoriteAircraft, aircraft) })}>
          {favoriteAircraft.includes(aircraft) ? 'Forget this aircraft' : 'Save this aircraft'}
        </button>
      )}
    </div>
  );
}

const LENGTHS = [45, 60, 90, 120, 180, 240, 360, 480];
const inWords = (minutes: number) => (minutes % 60 ? (minutes > 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60}` : `${minutes} min`) : `${minutes / 60} h`);

/** The other way around: how long there is, and then where that leads. */
function ByTime({ draft, onChoose }: { draft: Draft; onChoose: (changes: Partial<Draft>) => void }) {
  const [minutes, setMinutes] = useState(90);
  const [airports, setAirports] = useState<Airport[]>([]);
  const now = useNow();
  useEffect(() => void loadAirports().then(setAirports), []);
  const { from, airline } = draft;
  const found = useMemo(() => (from ? departuresFor(airports, from, minutes * 60, airlineOf(airline)) : []), [airports, from, airline, minutes]);
  return (
    <section className="group by-time">
      <h2>How long do you need?</h2>
      <div className="by-time-choice">
        <strong>{inWords(minutes)}</strong>
        <span>
          Back on the ground about <b>{timeOfDay(now + minutes * 60_000)}</b>
        </span>
      </div>
      <Slider label="Length of the flight" value={minutes} min={40} max={600} step={5} unit=" min" onChange={setMinutes} />
      <div className="by-time-quick">
        {LENGTHS.map((one) => (
          <button key={one} type="button" className="button quiet" aria-pressed={one === minutes} onClick={() => setMinutes(one)}>
            {inWords(one)}
          </button>
        ))}
      </div>
      <ul className="by-time-list" aria-label="Flights that take about this long">
        {found.map(({ airport, aircraft, secs }) => (
          <li key={airport.code}>
            <button type="button" onClick={() => onChoose({ to: toPlace(airport), aircraft, realTime: true })}>
              <span>
                <b>{airport.city}</b>
                <small>
                  {airport.country} · {airport.code}
                </small>
              </span>
              <span>
                <b>{duration(secs)}</b>
                <small>lands {timeOfDay(now + secs * 1000)}</small>
              </span>
            </button>
          </li>
        ))}
        {airports.length > 0 && found.length === 0 && <li className="hint">No large airport is that far from {from?.city} for this airline's fleet. Try another length.</li>}
      </ul>
      <p className="hint">Or type a destination above.</p>
    </section>
  );
}

function Form({ draft, onDone }: { draft: Draft; onDone: () => void }) {
  const change = (changes: Partial<Draft>) => setDraft(edit(draft, changes));
  const airline = airlineOf(draft.airline);
  const entry = entryOf(draft);
  const seat = seatOf(draft);
  const distance = kmOf(draft);
  const aircraft = aircraftNamed(draft.aircraft);
  const real = distance === undefined ? undefined : realSeconds(distance, aircraft?.cruiseKmh);
  const total = planSeconds(planOf(draft)) ?? 0;
  const same = draft.from !== null && draft.from.code === draft.to?.code;

  const fromHub = async (code: string) => {
    const airports = await loadAirports();
    const hub = airports.find((airport) => airport.code === code);
    if (hub) change({ from: toPlace(hub) });
  };

  const draw = async () => {
    if (!draft.from) return;
    const found = surprise(await loadAirports(), draft.from, draft.aircraft);
    if (found) change({ to: toPlace(found), mystery: true });
  };

  const near = airline.fleet.filter((e) => reaches(e.aircraft, distance ?? 0) !== false);
  const far = airline.fleet.filter((e) => !near.includes(e));
  const options = (entries: typeof near) =>
    entries.map(({ aircraft: id }) => {
      const found = aircraftNamed(id);
      return found && <option key={id} value={id}>{fullName(found)}</option>;
    });

  return (
    <Glass className="sheet create">
      <h1>Create flight</h1>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (flightOf(draft)) onDone();
        }}
      >
        <div className="scroll">
          <Favorites draft={draft} onChoose={change} />
          <section className="route-fields">
            <AirportField label="From" value={draft.from} onChange={(from) => change({ from })} />
            <button
              type="button"
              className="icon-button"
              aria-label="Swap from and to"
              disabled={!draft.from && !draft.to}
              onClick={() => change({ from: draft.to, to: draft.from })}
            >
              <ArrowLeftRight />
            </button>
            {draft.mystery ? (
              <div className="airport">
                <span>To</span>
                <div className="airport-box surprise">
                  <Dices />
                  <b>A surprise</b>
                  <button type="button" className="link" onClick={() => change({ to: null })}>
                    Choose myself
                  </button>
                </div>
              </div>
            ) : (
              <AirportField label="To" value={draft.to} onChange={(to) => change({ to })} />
            )}
          </section>
          <p className="hint route-hint" aria-live="polite">
            {draft.mystery ? (
              'You will know when you land.'
            ) : same ? (
              'Choose two different airports.'
            ) : distance !== undefined ? (
              `${km(distance)} by the shortest route.`
            ) : (
              <>
                {airline.name} flies from{' '}
                {airline.hubs.slice(0, 4).map((hub) => (
                  <button key={hub} type="button" className="link hub" onClick={() => void fromHub(hub)}>
                    {hub}
                  </button>
                ))}
              </>
            )}
          </p>

          {draft.from && !draft.to && <ByTime draft={draft} onChoose={change} />}

          <section className="group">
            {!draft.mystery && draft.from && (
              <Setting label="Surprise me" hint="A large airport drawn by lot. Its name stays a secret until you land.">
                <button type="button" className="button" onClick={() => void draw()}>
                  <Dices />
                  Draw a destination
                </button>
              </Setting>
            )}
            <Setting label="Airline">
              <select
                className="field"
                aria-label="Airline"
                value={draft.airline}
                onChange={(event) => change({ airline: event.target.value })}
              >
                {[...AIRLINES]
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map(({ code, name }) => (
                    <option key={code} value={code}>
                      {name}
                    </option>
                  ))}
              </select>
            </Setting>
            <Setting
              label="Aircraft"
              hint={
                <>
                  {aircraft?.rangeKm == null
                    ? 'Range not found in our sources.'
                    : `Range ${km(aircraft.rangeKm)}.`}
                  {distance !== undefined &&
                    reaches(draft.aircraft, distance) === false &&
                    ' That is too short for this route. You can still fly it here.'}
                  {entry?.leaving && ' On its way out of this fleet.'}
                </>
              }
            >
              <select
                className="field"
                aria-label="Aircraft"
                value={draft.aircraft}
                onChange={(event) => change({ aircraft: event.target.value })}
              >
                {far.length === 0 ? (
                  options(near)
                ) : (
                  <>
                    {near.length > 0 && <optgroup label="Can fly this route">{options(near)}</optgroup>}
                    <optgroup label="Range too short">{options(far)}</optgroup>
                  </>
                )}
              </select>
            </Setting>
            <Setting label="Cabin">
              <Segmented
                label="Cabin"
                value={draft.cabin}
                options={(entry?.cabins ?? []).map((value) => ({
                  value,
                  label: cabinName(draft.airline, value),
                }))}
                onChange={(cabin) => change({ cabin })}
              />
            </Setting>
            <Setting
              label="Seat"
              hint={
                <>
                  {seat ? `You sit in ${seat.id}. ` : ''}
                  <button type="button" className="link" onClick={() => open('cabin')}>
                    Choose on the seat map
                  </button>
                </>
              }
            >
              <Segmented
                label="Seat"
                value={seat?.kind ?? draft.seat}
                options={(Object.keys(SEATS) as SeatWish[]).map((value) => ({
                  value,
                  label: SEATS[value],
                }))}
                onChange={(wish) => change({ seat: wish, seatNumber: null })}
              />
            </Setting>
            <Setting label="Sound" hint="What you hear on the way. You can change it in flight.">
              <SoundChoice />
            </Setting>
          </section>

          <section className="group">
            <h2>Focus</h2>
            <input
              className="field wide"
              aria-label="What are you working on?"
              placeholder="What are you working on?"
              maxLength={120}
              value={draft.task}
              onChange={(event) => change({ task: event.target.value })}
            />
            <Setting
              label="Fly in real time"
              hint={
                real === undefined || draft.mystery
                  ? 'As long as the real flight takes.'
                  : `About ${duration(real)}, as the real flight takes.`
              }
            >
              <Switch
                label="Fly in real time"
                checked={draft.realTime && !draft.mystery}
                onChange={(realTime) => change({ realTime })}
              />
            </Setting>
            {!draft.realTime && (
              <PlanPicker plan={draft.plan} withOpen={false} onChange={(plan) => change({ plan })} />
            )}
          </section>
          <p className="hint source">
            Fleet as of {airline.asOf}, from Wikipedia. AeroFlow has no connection to {airline.name}.
          </p>
        </div>
        <div className="create-go">
          <p>
            {flightOf(draft) ? (
              <>
                <b>{duration(total)}</b> of focus{planOf(draft).kind === 'pomodoro' && ' and breaks'}
              </>
            ) : (
              'Choose where you want to go.'
            )}
          </p>
          <button type="submit" className="button primary large" disabled={!flightOf(draft)}>
            <Ticket />
            Get boarding pass
          </button>
        </div>
      </form>
    </Glass>
  );
}
