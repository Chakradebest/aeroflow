import { type PointerEvent, type ReactNode, type Ref, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { Flight, Session } from '../ipc';
import { current, useKeys, usePreferences, useTheme } from '../lib/state';
import { wayOf } from '../flight/way';
import { motionOf } from '../theme/themes';
import type { Camera } from './craft';
import type { Look, View, World } from './world';

/** CesiumJS is large, so it is only loaded once someone comes close. */
async function load() {
  (globalThis as { CESIUM_BASE_URL?: string }).CESIUM_BASE_URL = '/cesium/';
  return (await import('./world')).World;
}

/** Where the eye was, for coming back to it. */
let last: View | undefined;

export function WorldView({
  look,
  start,
  flight,
  camera = 'follow',
  remember = true,
  onView,
  onProblem,
  children,
  ref,
}: {
  look: Look;
  start: View;
  /** Looks out of this flight, instead of moving freely. */
  flight?: { flight: Flight; session: Session };
  camera?: Camera;
  /** Begins where the last one that remembers was left. */
  remember?: boolean;
  onView?: (view: View) => void;
  onProblem?: (text: string) => void;
  /** Drawn over the landscape, but under its credits. */
  children?: (world: World | null) => ReactNode;
  ref?: Ref<World | null>;
}) {
  const place = useRef<HTMLDivElement>(null);
  const credits = useRef<HTMLDivElement>(null);
  const [world, setWorld] = useState<World | null>(null);
  const round = useRef(0);
  const [again, setAgain] = useState(0);
  useImperativeHandle(ref, () => world as World, [world]);
  const preferences = usePreferences();
  const { online, earthQuality, frameRate, renderScale, shadows, smoothEdges } = preferences;
  const { google, cesium } = useKeys();
  const theme = useTheme();
  const latest = useRef({ onView, onProblem, flight, start });
  latest.current = { onView, onProblem, flight, start };

  // These can't be changed on a running world, so they make a new one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `preferences` only for motion.
  useEffect(() => {
    let made: World | undefined;
    let gone = false;
    const motion = motionOf(preferences, document.documentElement.dataset.still === 'true');
    load()
      .then((Maker) => {
        if (gone || !place.current || !credits.current) return;
        made = new Maker(
          place.current,
          {
            online,
            cities: google ? 'google' : cesium ? 'cesium' : null,
            quality: earthQuality,
            frameRate,
            renderScale,
            shadows,
            smoothEdges,
            motion,
            theme,
            credits: credits.current,
          },
          {
            view: (view) => {
              if (remember && !latest.current.flight) last = view;
              latest.current.onView?.(view);
            },
            problem: (text) => latest.current.onProblem?.(text),
            broken: () => {
              // A new one goes on where this one stopped. If that doesn't help, it says so.
              if (gone) return;
              if (round.current < 3) setAgain(++round.current);
              else latest.current.onProblem?.('The close-up Earth stopped drawing. Open this screen again.');
            },
          },
        );
        if (!latest.current.flight) made.stand((remember && last) || latest.current.start);
        setWorld(made);
        // For the checks in tools/smoke.mjs.
        (globalThis as { aeroflowWorld?: World }).aeroflowWorld = made;
      })
      .catch((error) => {
        console.error(error);
        latest.current.onProblem?.("The close-up Earth can't be drawn on this computer.");
      });
    return () => {
      gone = true;
      setWorld(null);
      made?.destroy();
    };
  }, [online, google, cesium, earthQuality, frameRate, renderScale, shadows, smoothEdges, theme, again]);

  useEffect(() => world?.show(look), [world, look]);

  // The title bar lies over bright photos now.
  useEffect(() => {
    document.documentElement.dataset.world = 'true';
    return () => {
      delete document.documentElement.dataset.world;
    };
  }, []);

  const inFlight = flight !== undefined;
  const route = flight ? `${flight.flight.number} ${flight.session.startedAt}` : '';
  // biome-ignore lint/correctness/useExhaustiveDependencies: `route` stands for the flight.
  useEffect(() => {
    if (!world || !flight) return;
    world.fly(flight.flight, () => {
      // Read afresh, so a pause holds the aircraft at once.
      const session = current().session ?? latest.current.flight?.session;
      return session ? wayOf(session, Date.now()) : 0;
    });
    return () => world.fly(null);
  }, [world, route]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new flight has to be told as well.
  useEffect(() => world?.setCamera(camera), [world, camera, route]);

  const follows = inFlight && camera !== 'free' && camera !== 'inside';
  const drag = (event: PointerEvent) => {
    if (follows && event.buttons === 1) world?.glanceBy(event.movementX, event.movementY);
  };
  return (
    <div
      className="world"
      data-ready={world !== null}
      onPointerDown={(event) => follows && event.currentTarget.setPointerCapture(event.pointerId)}
      onPointerMove={drag}
      onWheel={(event) => follows && world?.raiseBy(event.deltaY > 0 ? 1.12 : 1 / 1.12)}
    >
      <div ref={place} className="world-canvas" />
      {children?.(world)}
      <div ref={credits} className="world-credits" />
    </div>
  );
}
