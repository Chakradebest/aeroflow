/**
 * The way over the ground. Between airports it is a great circle; near them a flight follows the runway it
 * uses, and turns onto its course after take-off and off it before landing.
 */
import type { Flight } from '../ipc';
import { along, distanceKm, heading, profileOf } from './route';

type Spot = { lon: number; lat: number };
/** A runway, from one end to the other. */
export type Strip = [Spot, Spot];

const RAD = Math.PI / 180;
const KM = 111.195;
const turnOf = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180;

/** The longest runway that lies about right for the course, turned the way it is used. */
export function stripFor(strips: Strip[], course: number): Strip | undefined {
  let best: { strip: Strip; worth: number } | undefined;
  for (const [a, b] of strips)
    for (const strip of [[a, b], [b, a]] as Strip[]) {
      const long = distanceKm(...strip);
      const off = Math.abs(turnOf(heading(...strip), course));
      const worth = Math.min(long, 3.6) - off / 60;
      if (long > 1.1 && (!best || worth > best.worth)) best = { strip, worth };
    }
  return best?.strip;
}

export interface Place extends Spot {
  heading: number;
  /** To the right, in degrees, as a coordinated turn needs. */
  bank: number;
}

/** So far from the runway the flight is on its course. */
const JOINED = 60;

export class Path {
  private readonly km: number;
  constructor(
    private readonly flight: Pick<Flight, 'from' | 'to' | 'aircraft'>,
    /** The runways, turned as they are used. Without them the course leads over the middle of the airport. */
    private readonly start?: Strip | undefined,
    private readonly end?: Strip | undefined,
  ) {
    this.km = distanceKm(flight.from, flight.to);
  }

  at(flown: number): Place {
    const { lon, lat } = this.spot(flown);
    const step = 0.05;
    const course = this.course(flown);
    // Meters per second: slow near the ground, fast on the way.
    const away = Math.min(flown, this.km - flown);
    const speed = 80 + 150 * Math.min(1, away / 150);
    const bend = (turnOf(this.course(flown - step * 4), this.course(flown + step * 4)) * RAD) / (step * 8000);
    const low = Math.min(1, Math.max(0, (away - 2.4) / 1.2));
    const bank = Math.max(-25, Math.min(25, Math.atan((speed * speed * bend) / 9.81) / RAD)) * low;
    return { lon, lat, heading: course, bank };
  }

  private course(flown: number): number {
    const at = Math.max(0.03, Math.min(this.km - 0.03, flown));
    return heading(this.spot(at - 0.03), this.spot(at + 0.03));
  }

  private spot(flown: number): Spot {
    const { from, to, aircraft } = this.flight;
    const way = Math.max(0, Math.min(this.km, flown));
    const joined = Math.min(JOINED, this.km * 0.35);
    const profile = profileOf(aircraft.replace(/^(Airbus|Boeing) /, ''), this.km);
    if (this.start && way < joined) return bent(this.start, way, joined, profile.liftOff + 5, (km) => along(from, to, km / this.km), 0.25);
    const left = this.km - way;
    if (this.end && left < joined)
      // The same backwards: from where it comes to a stop, against the direction of landing.
      return bent([this.end[1], this.end[0]], left, joined, this.km - profile.touchDown + 14, (km) => along(from, to, 1 - km / this.km), distanceKm(...this.end) - (this.km - profile.touchDown) - 0.4);
    return along(from, to, way / this.km);
  }
}

/** Along the runway, straight on for a while, and then in a curve that joins the course. */
function bent(strip: Strip, way: number, joined: number, straight: number, course: (km: number) => Spot, skip: number): Spot {
  const [a, b] = strip;
  const east = KM * Math.cos(a.lat * RAD);
  const long = Math.max(0.1, distanceKm(a, b));
  const dir = [((b.lon - a.lon) * east) / long, ((b.lat - a.lat) * KM) / long] as const;
  const first = Math.min(straight, joined * 0.4);
  const begin = Math.max(0, Math.min(long / 4, skip));
  const back = (x: number, y: number): Spot => ({ lon: a.lon + x / east, lat: a.lat + y / KM });
  if (way <= first) return back(dir[0] * (way + begin), dir[1] * (way + begin));
  const flat = (spot: Spot) => [turnOf(a.lon, spot.lon) * east, (spot.lat - a.lat) * KM] as const;
  const [end, next] = [flat(course(joined)), flat(course(joined + 0.5))];
  const span = joined - first;
  const t = (way - first) / span;
  const [t2, t3] = [t * t, t * t * t];
  const mix = (i: 0 | 1) =>
    (2 * t3 - 3 * t2 + 1) * dir[i] * (first + begin) +
    (t3 - 2 * t2 + t) * span * dir[i] +
    (3 * t2 - 2 * t3) * end[i] +
    (t3 - t2) * span * (next[i] - end[i]) * 2;
  return back(mix(0), mix(1));
}
