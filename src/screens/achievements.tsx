import { Award } from 'lucide-react';
import { Glass } from '../glass/glass';
import { achievements } from '../lib/insights';
import { ClubCard } from './club-card';
import { change, usePreferences } from '../lib/state';
import { useLog } from '../lib/use-log';

export function AchievementsScreen() {
  const [log] = useLog();
  const { achievements: wanted } = usePreferences();
  if (!log) return null;
  if (!wanted)
    return (
      <div className="centered">
        <Glass className="notice">
          <h1>Achievements are off</h1>
          <p>Your flights are still logged. Turn them on again whenever you like.</p>
          <button type="button" className="button primary" onClick={() => change({ achievements: true })}>
            Turn on
          </button>
        </Glass>
      </div>
    );
  const all = achievements(log);
  const reached = all.filter(({ at }) => at !== undefined).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  const ahead = all.filter(({ at }) => at === undefined).sort((a, b) => b.have / b.need - a.have / a.need);
  const number = (value: number) => Math.floor(value).toLocaleString();
  return (
    <Glass className="sheet achievements">
      <div className="sheet-head">
        <h1>Achievements</h1>
        <button type="button" className="link" onClick={() => change({ achievements: false })}>
          Turn off
        </button>
      </div>
      <div className="scroll">
        <ClubCard log={log} />
        <ul>
          {reached.map(({ id, title, what, at }) => (
            <li key={id} data-reached="true">
              <Award />
              <div>
                <b>{title}</b>
                <p>{what}</p>
              </div>
              <span className="quiet">
                {new Date(at ?? 0).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
              </span>
            </li>
          ))}
          {ahead.map(({ id, title, what, have, need, unit }) => (
            <li key={id}>
              <Award />
              <div>
                <b>{title}</b>
                <p>{what}</p>
                <progress max={need} value={have} aria-label={`${title}: ${number(have)} of ${number(need)} ${unit}`} />
              </div>
              <span className="quiet">
                {number(have)} of {number(need)} {unit}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Glass>
  );
}
