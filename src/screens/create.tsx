import { ArrowLeftRight, Ticket } from 'lucide-react';
import { useState } from 'react';
import { AirportField, toPlace } from '../components/airport-field';
import { Segmented, Setting, Switch } from '../components/controls';
import { aircraftNamed, fullName } from '../data/aircraft';
import { AIRLINES } from '../data/airlines';
import { loadAirports } from '../data/airports';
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
} from '../flight/draft';
import { realSeconds } from '../flight/route';
import { Glass } from '../glass/glass';
import type { SeatWish } from '../ipc';
import { open, setDraft, useDraft, usePreferences, useSession } from '../lib/state';
import { duration, planSeconds } from '../lib/time';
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
            <AirportField label="To" value={draft.to} onChange={(to) => change({ to })} />
          </section>
          <p className="hint route-hint" aria-live="polite">
            {same ? (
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

          <section className="group">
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
                real === undefined
                  ? 'As long as the real flight takes.'
                  : `About ${duration(real)}, as the real flight takes.`
              }
            >
              <Switch
                label="Fly in real time"
                checked={draft.realTime}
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
