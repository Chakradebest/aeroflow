import { type PointerEvent, type Ref, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { goalOf } from '../flight/draft';
import type { Flight, Session } from '../ipc';
import { current, usePreferences } from '../lib/state';
import { elapsedMs } from '../lib/time';
import { attitudeAt } from '../flight/attitude';
import { momentOf } from '../flight/daylight';
import { statusAt } from '../flight/route';
import { wayOf } from '../flight/way';
import { aircraftNamed } from '../data/aircraft';
import { motionOf } from '../theme/themes';
import type { World } from '../world/world';
import type { CabinView, Place } from './cabin';
import type { Facts } from './displays';
import { sunAt } from './seat-facts';
import type { Seat } from './layout';
import { colorsOf, type Mood, shadeKind } from './look';

/** Where the aircraft is, for the screens, the sun and the horizon. Without a flight it cruises somewhere. */
function factsOf(airline: string, flying: { flight: Flight; session: Session } | undefined): Facts {
  const accent = colorsOf(airline).accent;
  const t = performance.now() / 1000;
  const sway = { pitch: 2 + Math.sin(t * 0.31) * 0.25, roll: Math.sin(t * 0.23) * 0.9 + Math.sin(t * 0.097) * 1.3 };
  if (!flying)
    return {
      from: '– – –', to: '– – –', fromCity: '', toCity: '', share: 0.5, leftKm: 0, left: undefined, paused: false,
      altitude: 11_000, speed: 900, heading: 70, climb: 0, accent, ...sway,
    };
  const { flight, session } = flying;
  const gone = elapsedMs(session, Date.now()) / 1000;
  const total = session.totalSecs;
  const share = wayOf(session, Date.now());
  const status = statusAt(flight, share);
  const { pitch, path } = attitudeAt(flight, status.flownKm);
  const climb = Math.max(-1, Math.min(1, path / 5));
  const cruise = aircraftNamed(flight.aircraft.replace(/^(Airbus|Boeing) /, ''))?.cruiseKmh ?? 840;
  return {
    from: flight.from.code, to: goalOf(flight).code, fromCity: flight.from.city, toCity: goalOf(flight).city,
    share, leftKm: Math.round(status.leftKm), left: total === null ? undefined : total - gone, paused: session.pausedAt !== null,
    altitude: status.altitude, speed: Math.round(cruise * (0.35 + 0.65 * Math.min(1, status.altitude / 9000))),
    heading: status.heading, climb, sun: sunAt(momentOf(current().preferences.daytime, status.position.lon, status.position.lat, new Date()), status.position.lat, status.position.lon), accent, roll: sway.roll * Math.min(1, status.height / 400), pitch,
  };
}

export function CabinCanvas({
  airline,
  aircraft,
  place,
  mood,
  shades,
  aside = 0,
  flying,
  world,
  onPick,
  onProblem,
  ref,
}: {
  airline: string;
  aircraft: string;
  place: Place;
  mood: Mood;
  /** From 0, which is open, to 1. */
  shades: number;
  /** Covered on the left, in pixels. */
  aside?: number;
  flying?: { flight: Flight; session: Session } | undefined;
  /** The landscape behind the windows. */
  world?: World | null | undefined;
  onPick?: ((seat: Seat) => void) | undefined;
  onProblem: (text: string) => void;
  ref?: Ref<CabinView | null>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<CabinView | null>(null);
  const [loading, setLoading] = useState(true);
  useImperativeHandle(ref, () => view as CabinView, [view]);
  const preferences = usePreferences();
  const { earthQuality, renderScale, shadows, smoothEdges } = preferences;
  const latest = useRef({ airline, flying, onPick, onProblem });
  latest.current = { airline, flying, onPick, onProblem };

  // biome-ignore lint/correctness/useExhaustiveDependencies: `preferences` only for motion.
  useEffect(() => {
    let made: CabinView | undefined;
    let gone = false;
    let watch: ResizeObserver | undefined;
    import('./cabin')
      .then(({ CabinView }) => {
        const element = canvas.current;
        if (gone || !element) return;
        const motion = motionOf(current().preferences, document.documentElement.dataset.still === 'true');
        made = new CabinView(element, { earthQuality, renderScale, shadows, smoothEdges }, motion, () => factsOf(latest.current.airline, latest.current.flying));
        const fit = () => made?.resize(element.clientWidth, element.clientHeight);
        fit();
        watch = new ResizeObserver(fit);
        watch.observe(element);
        (globalThis as { aeroflowCabin?: CabinView }).aeroflowCabin = made;
        setView(made);
      })
      .catch((error) => {
        console.error(error);
        latest.current.onProblem("The cabin couldn't be drawn on this computer.");
      });
    return () => {
      gone = true;
      watch?.disconnect();
      made?.dispose();
      setView(null);
    };
  }, [earthQuality, renderScale, shadows, smoothEdges]);

  useEffect(() => {
    if (!view) return;
    let gone = false;
    setLoading(true);
    view.show(airline, aircraft, place).then(
      () => !gone && setLoading(false),
      (error) => {
        if (gone) return;
        console.error(error);
        setLoading(false);
        latest.current.onProblem("This cabin couldn't be loaded.");
      },
    );
    return () => {
      gone = true;
    };
  }, [view, airline, aircraft, place]);

  const kind = shadeKind(aircraft, place.kind === 'seat' ? place.seat.cabin : undefined);
  useEffect(() => view?.setLight(mood, shades, kind), [view, mood, shades, kind]);
  useEffect(() => view?.setAside(aside), [view, aside]);

  useEffect(() => {
    if (!world || !view) return;
    world.sitIn(view.lead);
    return () => world.sitIn(undefined);
  }, [world, view]);

  // The title bar lies over a bright cabin.
  useEffect(() => {
    document.documentElement.dataset.world = 'true';
    return () => {
      delete document.documentElement.dataset.world;
    };
  }, []);

  const pressed = useRef<{ x: number; y: number; moved: number }>(undefined);
  const drag = (event: PointerEvent<HTMLCanvasElement>) => {
    const start = pressed.current;
    if (!start || event.buttons !== 1) return;
    start.moved += Math.hypot(event.movementX, event.movementY);
    view?.drag(event.movementX, event.movementY);
  };
  const release = (event: PointerEvent<HTMLCanvasElement>) => {
    const start = pressed.current;
    pressed.current = undefined;
    if (!start || start.moved > 5 || !onPick) return;
    const box = event.currentTarget.getBoundingClientRect();
    const seat = view?.pick((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
    if (seat) onPick(seat);
  };

  return (
    <div className="cabin-view" data-loading={loading}>
      <canvas
        ref={canvas}
        aria-label="Inside the aircraft. Drag to look around, use the arrow keys to move."
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          pressed.current = { x: event.clientX, y: event.clientY, moved: 0 };
        }}
        onPointerMove={drag}
        onPointerUp={release}
        onWheel={(event) => view?.zoomBy(event.deltaY > 0 ? 1.08 : 0.92)}
      />
      {loading && (
        <p className="cabin-loading" role="status">
          Getting the cabin ready
        </p>
      )}
    </div>
  );
}
