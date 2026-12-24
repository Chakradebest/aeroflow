/** How much of its way a flight has behind it, which isn't the same as how much of its time. */
import type { Session } from '../ipc';
import { elapsedMs } from '../lib/time';
import { distanceKm, travelled } from './route';

export function wayOf(session: Session, now: number): number {
  const { flight, totalSecs } = session;
  const share = totalSecs ? Math.min(1, elapsedMs(session, now) / 1000 / totalSecs) : 0;
  return flight ? travelled(share, totalSecs, distanceKm(flight.from, flight.to)) : share;
}
