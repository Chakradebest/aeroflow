/** Where a virtual flight is. Everything follows from its two ends and how far along it is. */
import type { Flight, Place } from '../ipc';

const RAD = Math.PI / 180;
const EARTH_KM = 6371.0088;

type Point = Pick<Place, 'lat' | 'lon'>;

/** Angle between two places as seen from the middle of the Earth, in radians. */
export function angleBetween(a: Point, b: Point): number {
  const half = (x: number, y: number) => Math.sin(((x - y) * RAD) / 2) ** 2;
  const h = half(a.lat, b.lat) + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * half(a.lon, b.lon);
  return 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const distanceKm = (a: Point, b: Point) => angleBetween(a, b) * EARTH_KM;

/** The place `share` of the way along the shortest route. */
export function along(a: Point, b: Point, share: number): Point {
  const angle = angleBetween(a, b);
  if (angle < 1e-9) return { lat: a.lat, lon: a.lon };
  const [p, q] = [Math.sin((1 - share) * angle), Math.sin(share * angle)].map((x) => x / Math.sin(angle)) as [number, number];
  const at = (f: (lat: number, lon: number) => number) =>
    p * f(a.lat * RAD, a.lon * RAD) + q * f(b.lat * RAD, b.lon * RAD);
  const x = at((lat, lon) => Math.cos(lat) * Math.cos(lon));
  const y = at((lat, lon) => Math.cos(lat) * Math.sin(lon));
  const z = at((lat) => Math.sin(lat));
  return { lat: Math.atan2(z, Math.hypot(x, y)) / RAD, lon: Math.atan2(y, x) / RAD };
}

/** Compass direction from `a` toward `b`, from 0 to 360. */
export function heading(a: Point, b: Point): number {
  const turn = (b.lon - a.lon) * RAD;
  const y = Math.sin(turn) * Math.cos(b.lat * RAD);
  const x =
    Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) -
    Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos(turn);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}

export type Stage = 'departure' | 'climb' | 'cruise' | 'descent' | 'arrival';

export interface Status {
  stage: Stage;
  position: Point;
  heading: number;
  /** Simulated, in meters above the airports. */
  height: number;
  /** The same, rounded for reading. */
  altitude: number;
  flownKm: number;
  leftKm: number;
}

const CRUISE_M = 11_000;
/** Turboprops and very short flights stay lower. */
const LOW_M = 6_000;
/** A 3 degree path, as every instrument approach has: 52 m down for every kilometer. */
const GLIDE = 52.4;

export interface Profile {
  km: number;
  /** Highest level, in meters. */
  top: number;
  /** Where the wheels leave the ground and touch it again, in kilometers along the way. */
  liftOff: number;
  touchDown: number;
  /** Kilometers from lift-off to the top. */
  climb: number;
  /** Steepness of the first climb, in degrees. */
  firstClimb: number;
}

export function profileOf(aircraft: string, km: number): Profile {
  const slow = /^ATR/.test(aircraft);
  const top = slow || km < 300 ? LOW_M : CRUISE_M;
  const climb = slow ? 110 : top === LOW_M ? 80 : 195;
  // A runway each, but never more than a tenth of a tiny hop.
  const roll = Math.min(slow ? 1.1 : 2.1, km / 10);
  const landing = Math.min(slow ? 0.9 : 1.7, km / 10);
  return { km, top, climb, liftOff: roll, touchDown: km - landing, firstClimb: (Math.atan((2 * top) / (climb * 1000)) * 180) / Math.PI };
}

/** The smaller of two heights, but round where they meet. */
function lower(a: number, b: number, round: number): number {
  const near = Math.max(round - Math.abs(a - b), 0) / round;
  return Math.min(a, b) - near * near * round * 0.25;
}

/** Simulated height above the airports after `flown` kilometers, in meters. */
export function heightAt({ top, climb, liftOff, touchDown }: Profile, flown: number): number {
  const up = flown - liftOff;
  const down = touchDown - flown;
  if (up <= 0 || down <= 0) return 0;
  // Steep at first and ever flatter, because thin air gives engines and wings less to work with.
  const climbing = up >= climb ? top : top * (1 - (1 - up / climb) ** 2);
  // The flare breaks the descent over the last few hundred meters.
  const flare = 0.35;
  const descending = down < flare ? (GLIDE * down * down) / (2 * flare) : GLIDE * (down - flare / 2);
  // On a short hop the one begins before the other ends.
  return Math.max(0, (climbing * (descending > top + 1200 ? top : lower(descending, top, 1200))) / top);
}

/**
 * How far along the way an aircraft is after a share of the session. A session is mostly shorter than the real
 * flight, but take-off and landing should still look like themselves: their first and last minute pass as
 * they do in reality, and the time is made up in between.
 */
export function travelled(share: number, secs: number | null, km: number): number {
  const progress = Math.max(0, Math.min(1, share));
  if (!secs || km < 40) return progress;
  const slow = Math.min(70, secs * 0.08);
  const run = (t: number) => {
    // 1.7 meters per second faster every second until 85, which is about when it lifts off.
    const until = 85 / 1.7;
    return t < until ? 0.85 * t * t : 0.85 * until * until + 85 * (t - until);
  };
  const [ends, speed] = [run(slow) / 1000, Math.min(85, slow * 1.7) / 1000];
  const [t, middle] = [progress * secs, secs - 2 * slow];
  if (2 * ends + middle * speed >= km) return progress;
  if (t <= slow) return run(t) / 1000 / km;
  if (t >= secs - slow) return 1 - run(secs - t) / 1000 / km;
  const x = (t - slow) / middle;
  const eased = x * x * x * (x * (x * 6 - 15) + 10);
  return (ends + speed * (t - slow) + (km - 2 * ends - middle * speed) * eased) / km;
}

export function statusAt(flight: Pick<Flight, 'from' | 'to' | 'aircraft'>, share: number): Status {
  const { from, to } = flight;
  const total = distanceKm(from, to);
  const progress = Math.max(0, Math.min(1, share));
  const profile = profileOf(flight.aircraft.replace(/^(Airbus|Boeing) /, ''), total);
  const flown = total * progress;
  const height = heightAt(profile, flown);
  const position = along(from, to, progress);
  const rising = flown < total / 2;
  const stage: Stage =
    flown < Math.min(profile.liftOff + 8, total * 0.08)
      ? 'departure'
      : flown > Math.max(profile.touchDown - 12, total * 0.92)
        ? 'arrival'
        : height > profile.top * 0.985
          ? 'cruise'
          : rising
            ? 'climb'
            : 'descent';
  return {
    stage,
    position,
    heading: progress < 0.999 ? heading(position, to) : heading(along(from, to, 0.99), to),
    height,
    altitude: Math.round(height / 100) * 100,
    flownKm: flown,
    leftKm: total * (1 - progress),
  };
}

/** Used where a source gives no cruise speed. */
const USUAL_KMH = 840;

/** About how long it takes in reality: cruising, plus half an hour for the slow ends. */
export function realSeconds(km: number, cruiseKmh: number | null | undefined): number {
  const minutes = (km / (cruiseKmh ?? USUAL_KMH)) * 60 + 30;
  return Math.max(1, Math.min(1080, Math.round(minutes / 5) * 5)) * 60;
}

/** Always the same for the same route. Real flights rarely have numbers from 9000 up. */
export function virtualNumber(airline: string, from: string, to: string): string {
  let sum = 0;
  for (const letter of from + to) sum = (sum * 31 + letter.charCodeAt(0)) % 1000;
  return `${airline}${9000 + sum}`;
}
