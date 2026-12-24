import { Search, X } from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { iconOf } from '../aircraft/models';
import { AirportField } from '../components/airport-field';
import { Slider, Switch } from '../components/controls';
import { AIRCRAFT, fullName } from '../data/aircraft';
import { distanceKm } from '../flight/route';
import { Glass } from '../glass/glass';
import { Toolbar } from '../glass/toolbar';
import { change, usePreferences } from '../lib/state';
import { useNow } from '../lib/use-now';
import { ADSB_LOL } from '../radar/adsblol';
import { DEMO } from '../radar/demo';
import { EVERYTHING, modelFor, operatorOf, passes, STALE_MS, Trails } from '../radar/logic';
import type { Contact, Route, Sweep } from '../radar/types';
import { FullscreenButton } from '../shell/fullscreen';
import type { Look, View, World } from '../world/world';
import { WorldView } from '../world/world-view';

const LOOK: Look = {
  mode: 'satellite',
  color: 'vivid', buildings: false, places: true, airports: true, borders: true, roads: false, realLight: false,
};

/** Chosen once per run. */
let demoChosen = false;

export function RadarScreen() {
  const { online } = usePreferences();
  const [demo, setDemo] = useState(demoChosen);
  if (!online && !demo)
    return (
      <div className="centered">
        <Glass className="notice">
          <h1>Live radar</h1>
          <p>
            Real aircraft in the air right now, as volunteers around the world receive them. The service
            adsb.lol sees your IP address and which area you look at.
          </p>
          <div className="row">
            <button type="button" className="button primary" onClick={() => change({ online: true })}>
              Turn on online maps
            </button>
            <button
              type="button"
              className="button"
              onClick={() => {
                demoChosen = true;
                setDemo(true);
              }}
            >
              Show a demonstration
            </button>
          </div>
        </Glass>
      </div>
    );
  return (
    <Radar
      demo={demo}
      onDemo={(next) => {
        demoChosen = next;
        setDemo(next);
      }}
    />
  );
}

/** Where to look first: above the user's own time zone, near enough to see single aircraft. */
const START: View = { lon: 5, lat: 50, height: 900_000 };

function Radar({ demo, onDemo }: { demo: boolean; onDemo: (demo: boolean) => void }) {
  const source = demo ? DEMO : ADSB_LOL;
  const world = useRef<World>(null);
  const [view, setView] = useState<View>(START);
  const [sweep, setSweep] = useState<Sweep>();
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [filters, setFilters] = useState(EVERYTHING);
  const [chosen, setChosen] = useState<string>();
  const trails = useRef(new Trails());
  const looked = useRef<{ lat: number; lon: number; at: number }>(undefined);
  const looking = useRef(view);
  looking.current = view;

  const ask = useCallback(async () => {
    const { lat, lon, height } = looking.current;
    // About as far as can be seen, within what the source gives.
    const radius = Math.min(source.reach, Math.max(60, (height / 1000) * 1.1));
    looked.current = { lat, lon, at: Date.now() };
    setBusy(true);
    try {
      const next = await source.around(lat, lon, radius);
      trails.current.add(next.contacts);
      setSweep(next);
      setProblem('');
    } catch (error) {
      // What was there stays, and gets older in plain sight.
      setProblem(String(error));
    } finally {
      setBusy(false);
    }
  }, [source]);

  // Asks again after a while, and sooner after moving to another place. Not while hidden.
  useEffect(() => {
    setSweep(undefined);
    setChosen(undefined);
    trails.current = new Trails();
    void ask();
    const timer = setInterval(() => {
      if (document.hidden) return;
      const last = looked.current;
      if (!last) return;
      const { lat, lon, height } = looking.current;
      const waited = (Date.now() - last.at) / 1000;
      const moved = distanceKm(last, { lat, lon }) > Math.max(40, height / 4000);
      if (waited >= source.every || (moved && waited > 4)) void ask();
    }, 1000);
    return () => clearInterval(timer);
  }, [ask, source]);

  const contacts = useMemo(
    () => (sweep?.contacts ?? []).filter((contact) => passes(contact, filters) || contact.id === chosen),
    [sweep, filters, chosen],
  );
  const contact = sweep?.contacts.find(({ id }) => id === chosen);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    world.current?.showTraffic(contacts, chosen, chosen ? trails.current.of(chosen) : [], setChosen);
  }, [contacts, chosen, ready]);

  const seek = async (event: FormEvent) => {
    event.preventDefault();
    const typed = filters.text.trim();
    if (!typed) return;
    const here = contacts[0];
    if (here) {
      setChosen(here.id);
      return void world.current?.goTo(here, 250_000);
    }
    setBusy(true);
    try {
      const found = await source.find(typed);
      if (!found) return setProblem(`Nothing in the air right now answers to “${typed}”.`);
      setProblem('');
      setFilters(EVERYTHING);
      setSweep({ contacts: [found], at: Date.now() });
      setChosen(found.id);
      await world.current?.goTo(found, 250_000);
    } catch (error) {
      setProblem(String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="explore">
      <WorldView
        ref={(made: World | null) => {
          world.current = made;
          setReady(Boolean(made));
        }}
        look={LOOK}
        start={START}
        remember={false}
        onView={setView}
        onProblem={setProblem}
      />
      <Glass className="explore-panel radar-panel">
        {demo && <p className="demo">Demonstration. These flights are made up.</p>}
        <form className="radar-search" onSubmit={seek}>
          <label htmlFor="radar-text">Callsign, registration, type or airline</label>
          <div className="airport-box">
            <Search />
            <input
              id="radar-text"
              autoComplete="off"
              spellCheck={false}
              placeholder="KLM, B789, PH-BHA"
              value={filters.text}
              onChange={(event) => setFilters({ ...filters, text: event.target.value })}
            />
            {filters.text && (
              <button type="submit" className="link">
                Find
              </button>
            )}
          </div>
        </form>
        <AirportField label="Look around" value={null} onChange={(place) => void world.current?.goTo(place, 300_000)} />
        <div className="explore-switches">
          <Range label="Above" value={filters.lowest} onChange={(lowest) => setFilters({ ...filters, lowest })} />
          <Range label="Below" value={filters.highest} onChange={(highest) => setFilters({ ...filters, highest })} />
          <div>
            Faster than
            <Slider
              label="Faster than"
              unit=" km/h"
              max={1000}
              step={50}
              value={filters.slowest}
              onChange={(slowest) => setFilters({ ...filters, slowest })}
            />
          </div>
          <div>
            On the ground
            <Switch label="On the ground" checked={filters.grounded} onChange={(grounded) => setFilters({ ...filters, grounded })} />
          </div>
          <div>
            Demonstration
            <Switch label="Demonstration" checked={demo} onChange={onDemo} />
          </div>
        </div>
        <Freshness sweep={sweep} busy={busy} count={contacts.length} />
        {problem && (
          <p className="warning" role="alert">
            {problem}
          </p>
        )}
        <p className="hint">
          {source.credit}. Up to {Math.round(source.reach)} km around the middle of the view. Not for navigation or
          safety.
        </p>
      </Glass>
      <Toolbar className="explore-place" label="View">
        <FullscreenButton />
        <span className="figure">{contacts.length} aircraft</span>
      </Toolbar>
      {contact && <Details contact={contact} source={source} onClose={() => setChosen(undefined)} />}
    </div>
  );
}

const Range = ({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) => (
  <div>
    {label}
    <Slider label={label} unit=" m" max={15_000} step={500} value={value} onChange={onChange} />
  </div>
);

function Freshness({ sweep, busy, count }: { sweep: Sweep | undefined; busy: boolean; count: number }) {
  const now = useNow();
  if (!sweep) return <p>{busy ? 'Listening' : 'No positions yet'}</p>;
  const age = Math.max(0, Math.round((now - sweep.at) / 1000));
  return (
    <p data-stale={age > 60}>
      {count === 0 ? 'No aircraft here match. ' : ''}
      {age > 60 ? `Out of date: positions are ${age} s old.` : `Updated ${age} s ago.`}
      {sweep.left !== undefined && sweep.left < 100 && ` ${sweep.left} requests left today.`}
    </p>
  );
}

const missing = <span className="quiet">Not reported</span>;

function Details({
  contact,
  source,
  onClose,
}: {
  contact: Contact;
  source: typeof ADSB_LOL;
  onClose: () => void;
}) {
  const now = useNow();
  const [route, setRoute] = useState<Route | null>();
  const { id, callsign } = contact;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per aircraft, not per position.
  useEffect(() => {
    let current = true;
    setRoute(undefined);
    source.route(contact).then(
      (found) => current && setRoute(found ?? null),
      () => current && setRoute(null),
    );
    return () => {
      current = false;
    };
  }, [id, callsign, source]);
  const model = modelFor(contact.type);
  const known = AIRCRAFT.find((one) => iconOf(fullName(one)) === `/aircraft/${model}.png`);
  const age = Math.max(0, Math.round((now - contact.seenAt) / 1000));
  const facts: [string, React.ReactNode][] = [
    ['Type', known ? `${fullName(known)} (${contact.type})` : contact.type],
    ['Registration', contact.registration],
    ['Operator', operatorOf(callsign)],
    ['Altitude', contact.grounded ? 'On the ground' : contact.altitude !== undefined && `${Math.round(contact.altitude).toLocaleString()} m`],
    ['Ground speed', contact.speed !== undefined && `${Math.round(contact.speed)} km/h`],
    ['Heading', contact.track !== undefined && `${Math.round(contact.track)}°`],
    ['Climbing', contact.climb !== undefined && `${contact.climb.toFixed(1)} m/s`],
    ['Position', `${contact.lat.toFixed(3)}, ${contact.lon.toFixed(3)}`],
    ['Usual route', route === undefined ? 'Looking' : route && `${route.from.code} to ${route.to.code}`],
  ];
  return (
    <Glass className="radar-details" role="region" aria-label="Aircraft">
      <header>
        {model && <img src={`/aircraft/${model}.png`} alt="" />}
        <h2>{callsign ?? contact.registration ?? `Unnamed (${id})`}</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
          <X />
        </button>
      </header>
      <dl>
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value || missing}</dd>
          </div>
        ))}
      </dl>
      <p className="hint" data-stale={age * 1000 > STALE_MS}>
        Heard {age} s ago.{age > 3 && ' The icon moves on by estimate.'}
      </p>
    </Glass>
  );
}
