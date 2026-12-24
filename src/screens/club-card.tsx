import type { PointerEvent } from 'react';
import type { LogEntry } from '../ipc';
import { membership } from '../lib/insights';
import { usePreferences } from '../lib/state';

const JET = 'M512 236c22 0 34 34 36 74l4 108 200 122c12 8 18 18 18 34v22l-216-66-10 150 66 50c8 6 12 14 12 24v18l-110-32-110 32v-18c0-10 4-18 12-24l66-50-10-150-216 66v-22c0-16 6-26 18-34l200-122 4-108c2-40 14-74 36-74Z';

/** The card of the AeroFlow Club, in the metal that the hours of focus have earned. */
export function ClubCard({ log }: { log: LogEntry[] }) {
  const { name } = usePreferences();
  const { tier, next, hours, km, flights, since } = membership(log);
  const tilt = (event: PointerEvent<HTMLElement>) => {
    const { style } = event.currentTarget;
    const box = event.currentTarget.getBoundingClientRect();
    const [x, y] = [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height];
    style.setProperty('--tilt-x', `${(0.5 - y) * 14}deg`);
    style.setProperty('--tilt-y', `${(x - 0.5) * 18}deg`);
    style.setProperty('--at-x', `${x * 100}%`);
    style.setProperty('--at-y', `${y * 100}%`);
  };
  const level = (event: PointerEvent<HTMLElement>) => {
    for (const property of ['--tilt-x', '--tilt-y', '--at-x', '--at-y']) event.currentTarget.style.removeProperty(property);
  };
  return (
    <section className="club" aria-label="Membership">
      <div className="club-card" data-tier={tier.name} onPointerMove={tilt} onPointerLeave={level}>
        <svg className="jet" viewBox="200 200 624 624" aria-hidden="true">
          <path d={JET} fill="currentColor" />
        </svg>
        <header>
          <span>AeroFlow Club</span>
          <span>{tier.name}</span>
        </header>
        <strong className="figure">{Math.floor(hours).toLocaleString()} h</strong>
        <footer>
          <span>{name || 'Focus traveler'}</span>
          <span>{since === undefined ? 'New member' : `Since ${new Date(since).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}`}</span>
        </footer>
      </div>
      <div className="club-next">
        <h2>{next ? `${next.name} at ${next.hours} hours` : 'The highest rank'}</h2>
        {next && <progress max={next.hours - tier.hours} value={hours - tier.hours} aria-label={`Toward ${next.name}`} />}
        <p className="hint">
          {flights.toLocaleString()} {flights === 1 ? 'flight' : 'flights'}, {Math.round(km).toLocaleString()} km flown. Only hours of focus count, however far you fly.
        </p>
      </div>
    </section>
  );
}
