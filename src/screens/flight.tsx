import { Map as MapIcon, Pause, PlaneLanding, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Place } from '../cabin/cabin';
import { CabinCanvas } from '../cabin/cabin-canvas';
import { layoutOf, type Seat, seatById, seatFor } from '../cabin/layout';
import { Confirm, Slider } from '../components/controls';
import { Figures } from '../components/figures';
import { PopButton } from '../components/pop';
import { Glass } from '../glass/glass';
import { Toolbar } from '../glass/toolbar';
import { api, type Phase, type Session } from '../ipc';
import {
  attempt,
  change,
  lookOutside,
  open,
  useLanded,
  useOutside,
  usePreferences,
  useSession,
} from '../lib/state';
import { FullscreenButton } from '../shell/fullscreen';
import { mixer } from '../sound/mixer';
import { SoundChoice } from '../sound/sound-choice';
import { silence, useMixer } from '../sound/use-flight-sound';
import type { Camera } from '../world/craft';
import type { Look, World } from '../world/world';
import { WorldView } from '../world/world-view';
import { lineAt } from '../flight/crew';
import { DAYTIMES, type Daytime } from '../flight/daylight';
import { wayOf } from '../flight/way';
import { clock, clockSeconds, duration, elapsedMs, positionAt, timeOfDay } from '../lib/time';
import { useNow } from '../lib/use-now';
import { Comfort, comfort } from './cabin';
import { FlightCard } from './flight-card';
import { MapLook } from './map-look';

const PHASES: Record<Phase['kind'], string> = {
  focus: 'Focus',
  shortBreak: 'Short break',
  longBreak: 'Long break',
};

export function FlightScreen() {
  const session = useSession();
  return session ? <InFlight session={session} /> : <OnGround />;
}

function OnGround() {
  const landed = useLanded();
  return (
    <div className="centered">
      <Glass className="notice">
        <h1>
          {landed?.flight
            ? `Welcome to ${landed.flight.to.city}`
            : landed
              ? "You've landed"
              : 'No flight in progress'}
        </h1>
        <p>
          {landed
            ? `${duration(landed.focusSecs)} of focus${landed.task ? ` on ${landed.task}` : ''}, logged at ${timeOfDay(landed.endedAt)}.`
            : 'Start one from Home, or choose a destination.'}
        </p>
        <div className="row">
          <button type="button" className="button primary" onClick={() => open('create')}>
            {landed ? 'Plan another' : 'Create flight'}
          </button>
          {landed && (
            <button type="button" className="button" onClick={() => open('log')}>
              Open FlightLog
            </button>
          )}
        </div>
      </Glass>
    </div>
  );
}

/** The outline of a cabin window, starting at the top and running clockwise. */
const WINDOW = 'M150 4 A146 146 0 0 1 296 150 V270 A146 146 0 0 1 4 270 V150 A146 146 0 0 1 150 4';

/** Not used in flight, where the aircraft decides. */
const ANYWHERE = { lon: 0, lat: 0, height: 10_000 };

type Inside = Place['kind'];
const isInside = (view: string): view is Inside => view === 'seat' || view === 'walk' || view === 'cockpit';
type Watching = Exclude<Camera, 'inside'> | Inside;
type Where = Watching | 'globe';
const VIEWS: { value: Where; label: string }[] = [
  { value: 'globe', label: 'Whole globe' },
  { value: 'flat', label: 'Flat map' },
  { value: 'seat', label: 'My seat' },
  { value: 'walk', label: 'Walk in the cabin' },
  { value: 'cockpit', label: 'Cockpit' },
  { value: 'film', label: 'Film' },
  { value: 'follow', label: 'Follow' },
  { value: 'front', label: 'Front quarter' },
  { value: 'rear', label: 'Rear quarter' },
  { value: 'side', label: 'From the side' },
  { value: 'engine', label: 'Engine' },
  { value: 'wing', label: 'Over the wing' },
  { value: 'above', label: 'From above' },
  { value: 'below', label: 'From below' },
  { value: 'wide', label: 'Wide landscape' },
  { value: 'orbit', label: 'Around the aircraft' },
  { value: 'outside', label: 'Straight ahead' },
  { value: 'free', label: 'Free camera' },
];

/** Stays as it was chosen, also after looking at another screen. */
let watched: Watching = 'seat';

function InFlight({ session }: { session: Session }) {
  const outside = useOutside() && session.flight !== null;
  const { online, mapMode, mapColor, mapNames, mapBorders, mapRoads, daytime } = usePreferences();
  const paused = session.pausedAt !== null;
  const now = useNow(!paused);
  const [problem, setProblem] = useState('');
  const [camera, setCamera] = useState(watched);
  /** Another seat than the own one, sat in while walking around. */
  const [visiting, setVisiting] = useState<Seat>();
  const [, refresh] = useState(0);
  const { flight } = session;
  const look = useMemo<Look>(
    () => ({
      // Styles belong to the map. Beside the aircraft lies the real land.
      mode: camera === 'flat' ? mapMode : 'satellite',
      color: camera === 'flat' ? mapColor : 'vivid',
      buildings: true,
      // Beside the aircraft, names would only float in the air.
      places: mapNames && camera === 'flat',
      airports: mapNames && camera === 'flat',
      borders: mapBorders && camera === 'flat',
      roads: mapRoads && camera === 'flat',
      realLight: camera !== 'flat',
      daytime,
    }),
    [mapMode, mapColor, mapNames, mapBorders, mapRoads, daytime, camera],
  );
  const place = useMemo<Place | undefined>(() => {
    if (!flight || !isInside(camera)) return undefined;
    if (camera === 'cockpit') return { kind: 'cockpit' };
    const layout = layoutOf(flight.airline, flight.aircraft);
    const own = visiting ?? seatById(layout, flight.seatNumber) ?? (layout && seatFor(layout, flight.cabin, flight.seat));
    if (!own) return undefined;
    return camera === 'walk' && !visiting ? { kind: 'walk', deck: own.deck } : { kind: 'seat', seat: own };
  }, [flight, camera, visiting]);
  const cabin = (world: World | null) =>
    flight && place && (
      <CabinCanvas
        airline={flight.airline}
        aircraft={flight.aircraft}
        place={place}
        flying={{ flight, session }}
        world={world}
        mood={comfort.mood}
        shades={comfort.shades}
        onPick={camera === 'walk' ? setVisiting : undefined}
        onProblem={setProblem}
      />
    );
  const watch = (where: Where) => {
    if (where === 'globe') return lookOutside(false);
    watched = where;
    setCamera(where);
    setVisiting(undefined);
    // Inside there is something to see without the maps as well.
    if (online || isInside(where)) lookOutside(true);
    else setAsking('online');
  };
  const [asking, setAsking] = useState<'end' | 'restart' | 'online'>();

  const elapsed = elapsedMs(session, now);
  const position = positionAt(session.phases, elapsed);
  const seconds = clockSeconds(session, now);
  const share = position ? position.into / (position.phase.secs * 1000) : undefined;
  const phase = position ? PHASES[position.phase.kind] : 'Focus';
  const landing =
    session.totalSecs === null ? undefined : now + session.totalSecs * 1000 - elapsed;
  const logged = elapsed >= 60_000 || session.totalSecs === null;

  const act = async (work: Promise<unknown>) => {
    setAsking(undefined);
    await attempt(work);
  };
  const end = async () => {
    setAsking(undefined);
    const done = await attempt(api.end());
    if (done !== undefined) open('home');
  };

  return (
    <div className="in-flight" data-paused={paused} data-route={session.flight !== null} data-outside={outside} data-inside={outside && place !== undefined}>
      {outside && flight && (online || !place) && (
        <WorldView
          look={look}
          start={ANYWHERE}
          flight={{ flight, session }}
          camera={isInside(camera) ? 'inside' : camera}
          onProblem={setProblem}
        >
          {place ? cabin : undefined}
        </WorldView>
      )}
      {outside && flight && !online && place && <div className="world" data-ready="true">{cabin(null)}</div>}
      {outside && place && (
        <Glass className="cabin-comfort">
          <Comfort flying aircraft={flight?.aircraft ?? ''} cabin={place.kind === 'seat' ? place.seat.cabin : undefined} onChange={() => refresh((n) => n + 1)} />
          {!online && (
            <button type="button" className="link" onClick={() => setAsking('online')}>
              Show the real landscape outside
            </button>
          )}
          {camera === 'walk' && (
            <p className="hint">
              {visiting ? (
                <button type="button" className="link" onClick={() => setVisiting(undefined)}>
                  Get up from {visiting.id}
                </button>
              ) : (
                'Arrow keys to walk, click a seat to sit down.'
              )}
            </p>
          )}
        </Glass>
      )}
      {outside && camera === 'flat' && online && (
        <Glass className="map-panel">
          <h2>Map</h2>
          <MapLook />
          <p className="hint">Drag to move, scroll to come closer.</p>
        </Glass>
      )}
      {outside && problem && (
        <p className="flight-problem" role="alert">
          {problem} Your flight goes on.
        </p>
      )}
      <h1>{session.task || 'Focus flight'}</h1>
      <Glass className="window">
        <svg viewBox="0 0 300 424" className="window-progress" aria-hidden="true">
          <path d={WINDOW} pathLength="1" />
          {share !== undefined && (
            <path d={WINDOW} pathLength="1" className="done" style={{ strokeDashoffset: 1 - share }} />
          )}
        </svg>
        <p className="window-phase">{paused ? 'On hold' : phase}</p>
        <time className="window-clock" role="timer" data-long={seconds >= 3600}>
          <Figures>{clock(seconds)}</Figures>
        </time>
        <p className="window-landing">
          {landing === undefined
            ? `Since ${timeOfDay(session.startedAt)}`
            : paused
              ? 'Landing time on hold'
              : `Lands at ${timeOfDay(landing)}`}
        </p>
      </Glass>
      {session.flight && <Crew session={session} elapsed={elapsed} now={now} />}
      {session.phases.length > 1 && position && (
        <ol className="phases" aria-label="Blocks of this flight">
          {session.phases.map((block, index) => (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: blocks never move.
              key={index}
              data-kind={block.kind}
              aria-current={index === position.index ? 'step' : undefined}
              title={`${PHASES[block.kind]}, ${duration(block.secs)}`}
              style={{ flexGrow: block.secs }}
            >
              <i
                style={{
                  width: `${index < position.index ? 100 : index > position.index ? 0 : (share ?? 0) * 100}%`,
                }}
              />
            </li>
          ))}
        </ol>
      )}
      {session.interrupted ? (
        <Glass className="notice small">
          <AwayNotice session={session} />
        </Glass>
      ) : (
        <Toolbar className="flight-bar" label="Flight">
          <button
            type="button"
            className="button primary large"
            aria-keyshortcuts="Space"
            onClick={() => void act(paused ? api.resume() : api.pause())}
          >
            {paused ? <Play /> : <Pause />}
            {paused ? 'Resume' : 'Pause'}
          </button>
          <button type="button" className="button quiet large" onClick={() => setAsking('restart')}>
            <RotateCcw />
            Restart
          </button>
          <button type="button" className="button quiet large" onClick={() => setAsking('end')}>
            <PlaneLanding />
            End flight
          </button>
          {session.flight && (
            <select
              className="field view-choice"
              aria-label="Camera"
              value={outside ? camera : 'globe'}
              onChange={(event) => watch(event.target.value as Where)}
            >
              {VIEWS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
          {session.flight && outside && camera !== 'flat' && (
            <select
              className="field view-choice daytime"
              aria-label="Time of day"
              value={daytime}
              onChange={(event) => change({ daytime: event.target.value as Daytime })}
            >
              {DAYTIMES.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
          {session.flight && !outside && online && (
            <PopButton label="Map" title="What the flat map looks like" icon={<MapIcon />}>
              <MapLook />
            </PopButton>
          )}
          <SoundButton />
          <FullscreenButton />
        </Toolbar>
      )}
      {session.flight && session.totalSecs !== null && (
        <FlightCard flight={session.flight} share={wayOf(session, now)} />
      )}
      {asking === 'end' && (
        <Confirm
          title="End this flight?"
          body={
            logged
              ? 'What you did so far goes in your FlightLog.'
              : "It's under a minute, so it won't be logged."
          }
          action="End flight"
          onConfirm={() => void end()}
          onCancel={() => setAsking(undefined)}
        />
      )}
      {asking === 'online' && (
        <Confirm
          title="Look outside with online maps?"
          body="Photos, terrain and buildings come from public map services. They see your IP address and which places you fly over."
          action="Turn on online maps"
          cancel="Not now"
          onConfirm={() => {
            setAsking(undefined);
            change({ online: true });
            lookOutside(true);
          }}
          onCancel={() => setAsking(undefined)}
        />
      )}
      {asking === 'restart' && (
        <Confirm
          title="Start again from the beginning?"
          body={`The ${clock(Math.floor(elapsed / 1000))} so far won't be logged.`}
          action="Restart"
          onConfirm={() => void act(api.restart())}
          onCancel={() => setAsking(undefined)}
        />
      )}
    </div>
  );
}

let stowed = 0;
/** The crew's words, and at first a card with what makes a good flight. */
function Crew({ session, elapsed, now }: { session: Session; elapsed: number; now: number }) {
  const { crew } = usePreferences();
  const [, refresh] = useState(0);
  const line = crew ? lineAt(session, now) : undefined;
  const card = crew && elapsed < 45_000 && stowed !== session.startedAt;
  return (
    <>
      <p className="crew" role="status" data-shown={line !== undefined}>
        {line && (
          <>
            <small>Cabin crew</small>
            {line.text}
          </>
        )}
      </p>
      {card && (
        <aside className="safety-card" aria-label="For this flight">
          <header>
            <b>For this flight</b>
            <span>{session.flight?.seatNumber}</span>
          </header>
          <ol>
            <li>Silence your phone and put it out of sight.</li>
            <li>Turn to your work. The flight runs by itself, also when this window is closed.</li>
            <li>If the view distracts you, close the window shade.</li>
            <li>You are done when you land. Until then, stay seated.</li>
          </ol>
          <button
            type="button"
            className="link"
            onClick={() => {
              stowed = session.startedAt;
              refresh((n) => n + 1);
            }}
          >
            Stow the card
          </button>
        </aside>
      )}
    </>
  );
}

/** Volume and choice of sound, without leaving the flight. */
function SoundButton() {
  const { soundVolume } = usePreferences();
  const { playing } = useMixer();
  return (
    <PopButton label="Sound" title="Sound of this flight" icon={playing ? <Volume2 /> : <VolumeX />}>
      <SoundChoice onChange={() => silence(false)} />
      <Slider label="Volume" value={soundVolume} onChange={(volume) => change({ soundVolume: volume })} />
      <div className="row">
        <button
          type="button"
          className="button"
          onClick={() => {
            silence(playing);
            if (playing) mixer.pause();
            else mixer.play();
          }}
        >
          {playing ? 'Pause sound' : 'Play sound'}
        </button>
        <button type="button" className="link" onClick={() => open('sound')}>
          Sound library
        </button>
      </div>
    </PopButton>
  );
}

/** Shown when AeroFlow was closed during a session. Only the user knows if they went on. */
export function AwayNotice({ session }: { session: Session }) {
  const since = session.pausedAt ?? session.lastSeen;
  const resume = async (countAway: boolean) => {
    if ((await attempt(api.resume(countAway))) !== undefined) open('flight');
  };
  return (
    <div className="away">
      <p>
        AeroFlow was closed at {timeOfDay(since)}
        {onDay(since)}. Your flight has been on hold since.
      </p>
      <div className="row">
        <button type="button" className="button primary" onClick={() => void resume(false)}>
          Resume flight
        </button>
        <button type="button" className="button" onClick={() => void resume(true)}>
          Count the time away
        </button>
      </div>
    </div>
  );
}

const onDay = (ms: number) =>
  new Date(ms).toDateString() === new Date().toDateString()
    ? ''
    : ` on ${new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}`;
