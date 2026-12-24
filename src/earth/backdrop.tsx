import { type PointerEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { along, angleBetween } from '../flight/route';
import type { Place, Session } from '../ipc';
import {
  type Screen,
  setEarthWorks,
  useDraft,
  useOutside,
  usePreferences,
  useScreen,
  useSession,
  useTheme,
} from '../lib/state';
import { elapsedMs } from '../lib/time';
import { useNow } from '../lib/use-now';
import { motionOf } from '../theme/themes';
import { Earth, type Pose } from './earth';

const HOME: Pose = { distance: 3.5, x: 0.16, y: -0.1, lat: 24 };
/** Leaves the greeting its own patch of sky. */
const HOME_NARROW: Pose = { distance: 4.2, x: 0.62, y: 0.12, lat: 24 };
/** Low over the horizon, as from a cabin window. */
const FLYING: Pose = { distance: 2.15, x: 0, y: -1.32, lat: 24 };
const ASIDE: Pose = { distance: 3.3, x: 0.95, y: -0.55, lat: 18 };

/** How far south of the route to look from, in degrees. Less for short routes, which would leave the view. */
const southOf = (from: Place, to: Place) => Math.min(20, angleBetween(from, to) * 20);

const narrow = matchMedia('(max-width: 62rem)');
const onNarrow = (then: () => void) => {
  narrow.addEventListener('change', then);
  return () => narrow.removeEventListener('change', then);
};

const poseFor = (screen: Screen, flying: boolean, small: boolean): Pose =>
  screen === 'home' ? (small ? HOME_NARROW : HOME) : screen === 'flight' && flying ? FLYING : ASIDE;

/** Close enough to fill the free part of the window, far enough to show both ends. */
const poseForRoute = (from: Place, to: Place, small: boolean): Pose => ({
  distance: Math.min(5, 1.5 + angleBetween(from, to) * 2.4) * (small ? 1.15 : 1),
  x: small ? 0.6 : 0.42,
  y: 0,
  lat: 0,
});

const shareOf = (session: Session, now: number) =>
  session.totalSecs ? elapsedMs(session, now) / 1000 / session.totalSecs : 0;

/** The route to show, if any: the flight in progress, or the one being planned. */
function useRoute() {
  const session = useSession();
  const draft = useDraft();
  const screen = useScreen();
  if (session?.flight) {
    const { from, to, mystery } = session.flight;
    // A line would give the destination away.
    if (mystery) return null;
    return screen === 'flight' || screen === 'home' ? { from, to, session } : null;
  }
  const { from, to } = draft;
  if (draft.mystery || session || screen !== 'create' || !from || !to || from.code === to.code) return null;
  return { from, to, session: null };
}

export function Backdrop() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const earth = useRef<Earth>(undefined);
  const [visible, setVisible] = useState(false);
  const { earthQuality, earthTurns, earthClouds, earthColor, frameRate, motion, motionAmount } = usePreferences();
  const preferences = usePreferences();
  const { air, light, accent } = useTheme();
  const screen = useScreen();
  const flying = useSession() !== null;
  const small = useSyncExternalStore(onNarrow, () => narrow.matches);
  const route = useRoute();
  const { from, to } = route ?? {};
  // The same object until something changes, or the camera would never arrive.
  const pose = useMemo(
    () =>
      from && to && screen !== 'home'
        ? poseForRoute(from, to, small)
        : poseFor(screen, flying, small),
    [from, to, screen, flying, small],
  );
  const running = route?.session != null && route.session.pausedAt === null;
  const now = useNow(running);

  const still = document.documentElement.dataset.still === 'true';
  const options = {
    frameRate,
    turns: earthTurns,
    clouds: earthClouds,
    air,
    tone: earthColor,
    stars: !light,
    motion: motionOf(preferences, still && motion === 'system'),
  };
  const latest = useRef({ options, pose });
  latest.current = { options, pose };

  // Only another quality needs a new Earth. Antialiasing can't be changed on a running one.
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const { options, pose } = latest.current;
    let made: Earth;
    try {
      made = new Earth(element, { ...options, quality: earthQuality }, pose, () => setVisible(true));
    } catch (error) {
      console.error('The Earth needs WebGL, which is not available.', error);
      setEarthWorks(false);
      return;
    }
    earth.current = made;
    setEarthWorks(true);
    const resize = () => made.resize(innerWidth, innerHeight);
    resize();
    addEventListener('resize', resize);
    return () => {
      removeEventListener('resize', resize);
      earth.current = undefined;
      made.dispose();
      setVisible(false);
    };
  }, [earthQuality]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `options` is new on every render.
  useEffect(() => {
    earth.current?.set(latest.current.options);
  }, [frameRate, earthTurns, earthClouds, earthColor, air, light, motion, motionAmount, still]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new Earth needs its route again.
  useEffect(() => {
    earth.current?.setRoute(from && to ? { from, to } : null, accent);
  }, [from, to, accent, earthQuality]);

  const share = route?.session ? shareOf(route.session, now) : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: as above.
  useEffect(() => {
    earth.current?.setProgress(share);
    // The middle of the route, leaning toward where the flight is.
    const middle = from && to && along(from, to, share === null ? 0.5 : 0.35 + share * 0.3);
    // Seen from the south, or a great circle would look like a straight line.
    earth.current?.follow(
      from && to && middle ? { lon: middle.lon, lat: middle.lat - southOf(from, to) } : null,
    );
  }, [from, to, share, accent, earthQuality]);

  useEffect(() => earth.current?.go(pose), [pose]);

  const outside = useOutside();
  const covered = screen === 'earth' || screen === 'radar' || screen === 'cabin' || (screen === 'flight' && outside && route?.session != null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new Earth has to be told again.
  useEffect(() => earth.current?.rest(covered), [covered, earthQuality]);

  const drag = (event: PointerEvent) => {
    if (event.buttons === 1) earth.current?.drag(event.movementX, event.movementY);
  };
  return (
    <div className="backdrop" data-light={light}>
      <canvas
        key={earthQuality}
        ref={canvas}
        aria-hidden="true"
        data-visible={visible}
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={drag}
        onWheel={(event) => earth.current?.zoomBy(event.deltaY > 0 ? 1.09 : 1 / 1.09)}
      />
    </div>
  );
}
