/** What the cabin crew says on the way. Few words, and never in the middle of a stretch of work. */
import type { Session } from '../ipc';
import { duration, elapsedMs, positionAt } from '../lib/time';
import { goalOf } from './draft';
import { statusAt } from './route';
import { wayOf } from './way';

export interface Line {
  id: string;
  text: string;
}

/** The line for this moment, or none. Each belongs to a few seconds, and isn't caught up on later. */
export function lineAt(session: Session, now: number): Line | undefined {
  const { flight, totalSecs, pausedAt } = session;
  if (!flight || !totalSecs || pausedAt !== null) return undefined;
  const gone = elapsedMs(session, now) / 1000;
  const left = totalSecs - gone;
  const during = (at: number, long = 9) => gone >= at && gone < at + long;
  const to = goalOf(flight).city;
  if (during(2)) return { id: 'welcome', text: 'Boarding is complete. Please silence your phone.' };
  if (during(13)) return { id: 'go', text: `Cabin crew, take your seats for take-off.` };
  if (totalSecs > 600) {
    if (during(totalSecs / 2)) return { id: 'half', text: `We are halfway. ${duration(Math.round(left / 60) * 60)} to go.` };
    const at = positionAt(session.phases, gone * 1000);
    if (at && at.index > 0 && at.into < 9000)
      return at.phase.kind === 'focus'
        ? { id: `focus ${at.index}`, text: 'Welcome back to your seat. Time to go on.' }
        : { id: `break ${at.index}`, text: `You may leave your seat for ${duration(at.phase.secs)}. Stretch your legs.` };
    const [here, before] = [statusAt(flight, wayOf(session, now)), statusAt(flight, wayOf(session, now - 9000))];
    if (here.stage !== before.stage) {
      if (here.stage === 'cruise') return { id: 'cruise', text: 'We have reached cruising altitude. Settle in, and enjoy the quiet.' };
      if (here.stage === 'descent') return { id: 'descent', text: `We are starting our descent toward ${to}. Time to round off.` };
    }
  }
  if (left > 1 && left <= 40 && left > 31) return { id: 'landing', text: 'Cabin crew, please prepare for landing.' };
  return undefined;
}
