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
  /** Simulated, in meters. */
  altitude: number;
  flownKm: number;
  leftKm: number;
}

/** Climbing and descending take about 200 km each, but at most a third of the way. */
const SLOPE_KM = 200;
const CRUISE_M = 11_000;
/** Turboprops and very short flights stay lower. */
const LOW_M = 6_000;

export function statusAt(flight: Pick<Flight, 'from' | 'to' | 'aircraft'>, share: number): Status {
  const { from, to } = flight;
  const total = distanceKm(from, to);
  const progress = Math.max(0, Math.min(1, share));
  const slope = Math.min(SLOPE_KM / total, 1 / 3);
  const top = flight.aircraft.startsWith('ATR') || total < 300 ? LOW_M : CRUISE_M;
  const rise = Math.min(progress / slope, (1 - progress) / slope, 1);
  const smooth = rise * rise * (3 - 2 * rise);
  const position = along(from, to, progress);
  const stage: Stage =
    progress < slope * 0.06
      ? 'departure'
      : progress < slope
        ? 'climb'
        : progress <= 1 - slope
          ? 'cruise'
          : progress <= 1 - slope * 0.06
            ? 'descent'
            : 'arrival';
  return {
    stage,
    position,
    heading: progress < 0.999 ? heading(position, to) : heading(along(from, to, 0.99), to),
    altitude: Math.round((top * smooth) / 100) * 100,
    flownKm: total * progress,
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
