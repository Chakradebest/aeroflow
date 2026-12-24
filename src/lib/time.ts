import type { Phase, Plan, Session } from '../ipc';

/** The same sum as Session::elapsed_ms in Rust: from timestamps, so nothing can drift. */
export function elapsedMs(session: Session, now: number): number {
  const raw = Math.max(0, (session.pausedAt ?? now) - session.startedAt - session.pausedMs);
  return session.totalSecs === null ? raw : Math.min(raw, session.totalSecs * 1000);
}

export interface Position {
  index: number;
  phase: Phase;
  /** Milliseconds into this phase. */
  into: number;
}

/** Which block a session is in. `undefined` for open sessions. */
export function positionAt(phases: Phase[], elapsed: number): Position | undefined {
  let start = 0;
  for (const [index, phase] of phases.entries()) {
    const length = phase.secs * 1000;
    if (elapsed < start + length || index === phases.length - 1)
      return { index, phase, into: Math.min(elapsed - start, length) };
    start += length;
  }
  return undefined;
}

/** What the big clock shows: time left in this block, or time so far for open sessions. */
export function clockSeconds(session: Session, now: number): number {
  const elapsed = elapsedMs(session, now);
  const position = positionAt(session.phases, elapsed);
  // Round up while counting down, so 25:00 shows first and 00:00 only at the end.
  return position
    ? Math.ceil((position.phase.secs * 1000 - position.into) / 1000)
    : Math.floor(elapsed / 1000);
}

export function planSeconds(plan: Plan): number | null {
  if (plan.kind === 'open') return null;
  if (plan.kind === 'countdown') return plan.secs;
  if (plan.kind === 'custom') return plan.blocks.reduce((sum, { secs }) => sum + secs, 0);
  const breaks = plan.rounds - 1;
  const long = Math.floor(breaks / plan.longEvery);
  return plan.rounds * plan.focus + long * plan.long + (breaks - long) * plan.short;
}

const two = (n: number) => String(n).padStart(2, '0');

export function clock(seconds: number): string {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`;
}

/** 45 min, 2 h, 2 h 5 min */
export function duration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export const timeOfDay = (ms: number) =>
  new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

export const zulu = (at: Date) => `${two(at.getUTCHours())}:${two(at.getUTCMinutes())}Z`;

/** Today, Yesterday, or the date. */
export function dayName(ms: number, now = Date.now()): string {
  const midnight = (at: number) => new Date(at).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(now) - midnight(ms)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return new Date(ms).toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}
