import { useState } from 'react';
import { Segmented } from '../components/controls';
import { Glass } from '../glass/glass';
import { type Period, periods, type Rank, ranking, totals } from '../lib/insights';
import { open, usePreferences } from '../lib/state';
import { duration } from '../lib/time';
import { useLog } from '../lib/use-log';

export function StatisticsScreen() {
  const [log] = useLog();
  const [by, setBy] = useState<'week' | 'month'>('week');
  const [table, setTable] = useState(false);
  const { weeklyGoal } = usePreferences();
  if (!log) return null;
  if (log.length === 0)
    return (
      <div className="centered">
        <Glass className="notice">
          <h1>No statistics yet</h1>
          <p>They begin with your first flight of a minute or more.</p>
          <button type="button" className="button primary" onClick={() => open('home')}>
            Go to Home
          </button>
        </Glass>
      </div>
    );
  const all = totals(log);
  const chart = periods(log, by, 12);
  return (
    <Glass className="sheet statistics">
      <h1>Statistics</h1>
      <div className="scroll">
        <p className="hero">
          <b>{duration(all.secs)}</b> of focus in {all.sessions.toLocaleString()} {all.sessions === 1 ? 'session' : 'sessions'}
        </p>
        <dl className="facts">
          <Fact label="Completed">{Math.round((all.completed / all.sessions) * 100)}%</Fact>
          <Fact label="Longest session">{duration(all.longest)}</Fact>
          <Fact label="Most days in a row">{all.streak}</Fact>
          <Fact label="Flights with a route">{all.flights.toLocaleString()}</Fact>
          <Fact label="Flown">{all.km.toLocaleString()} km</Fact>
          <Fact label="Cities reached">{all.cities}</Fact>
        </dl>
        <section>
          <div className="chart-head">
            <h2>Focus per {by}</h2>
            <span className="row">
              <Segmented
                label="Period"
                value={by}
                options={[
                  { value: 'week', label: 'Weeks' },
                  { value: 'month', label: 'Months' },
                ]}
                onChange={setBy}
              />
              <button type="button" className="button quiet" aria-pressed={table} onClick={() => setTable(!table)}>
                Table
              </button>
            </span>
          </div>
          {table ? <Table rows={chart} /> : <Bars rows={chart} goal={by === 'week' ? weeklyGoal * 60 : undefined} />}
        </section>
        <div className="ranks">
          <Ranks title="Airlines" rows={ranking(log, ({ flight }) => flight?.airlineName)} />
          <Ranks title="Aircraft" rows={ranking(log, ({ flight }) => flight?.aircraft)} />
          <Ranks title="Destinations" rows={ranking(log, ({ flight }) => flight?.to.city)} />
          <Ranks title="Tasks" rows={ranking(log, ({ task }) => task || undefined)} />
        </div>
      </div>
    </Glass>
  );
}

const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);

/** Round numbers of hours for the lines behind the bars. */
export function scale(most: number): number[] {
  const hours = Math.max(1, most / 3600);
  const step = [0.5, 1, 2, 5, 10, 20, 50, 100, 200].find((size) => hours / size <= 4) ?? 500;
  return Array.from({ length: Math.ceil(hours / step) + 1 }, (_, i) => i * step);
}

function Bars({ rows, goal }: { rows: Period[]; goal: number | undefined }) {
  const [over, setOver] = useState<number>();
  const most = Math.max(...rows.map(({ secs }) => secs), goal ?? 0);
  const lines = scale(most);
  const top = (lines.at(-1) ?? 1) * 3600;
  const shown = over === undefined ? undefined : rows[over];
  return (
    <figure className="bars" onPointerLeave={() => setOver(undefined)}>
      <div className="bars-plot">
        {lines.map((line) => (
          <span key={line} className="bars-line" style={{ bottom: `${((line * 3600) / top) * 100}%` }}>
            <em>{line} h</em>
          </span>
        ))}
        {goal !== undefined && (
          <span className="bars-goal" style={{ bottom: `${(goal / top) * 100}%` }}>
            <em>Goal</em>
          </span>
        )}
        <ol>
          {rows.map((row, i) => (
            // biome-ignore lint/a11y/noNoninteractiveTabindex: the values are read by going from bar to bar.
            <li key={row.from} tabIndex={0} aria-label={`${row.name}: ${duration(row.secs)}, ${row.flights} sessions`} data-over={over === i} onPointerEnter={() => setOver(i)} onFocus={() => setOver(i)} onBlur={() => setOver(undefined)}>
              <i style={{ height: `${(row.secs / top) * 100}%` }} />
            </li>
          ))}
        </ol>
        {shown && over !== undefined && (
          <div className="bars-tip" style={{ left: `${((over + 0.5) / rows.length) * 100}%` }} data-side={over > rows.length * 0.7 ? 'left' : over < 2 ? 'right' : ''}>
            <b>{duration(shown.secs)}</b>
            <span>{shown.name}</span>
            <span>
              {shown.flights} {shown.flights === 1 ? 'session' : 'sessions'}
            </span>
          </div>
        )}
      </div>
      <ol className="bars-names" aria-hidden="true">
        {rows.map((row, i) => (
          <li key={row.from}>{(rows.length - 1 - i) % 2 === 0 ? row.label : ''}</li>
        ))}
      </ol>
    </figure>
  );
}

const Table = ({ rows }: { rows: Period[] }) => (
  <table className="chart-table">
    <thead>
      <tr>
        <th scope="col">Period</th>
        <th scope="col">Focus</th>
        <th scope="col">Sessions</th>
      </tr>
    </thead>
    <tbody>
      {[...rows].reverse().map((row) => (
        <tr key={row.from}>
          <th scope="row">{row.name}</th>
          <td>{duration(row.secs)}</td>
          <td>{row.flights}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

function Ranks({ title, rows }: { title: string; rows: Rank[] }) {
  if (rows.length === 0) return null;
  const most = Math.max(...rows.map(({ flights }) => flights));
  return (
    <section>
      <h2>{title}</h2>
      <ol>
        {rows.map(({ name, flights, secs }) => (
          <li key={name} title={duration(secs)}>
            <span>{name}</span>
            <b>{flights}</b>
            <i style={{ width: `${(flights / most) * 100}%` }} />
          </li>
        ))}
      </ol>
    </section>
  );
}
