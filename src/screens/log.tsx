import { useEffect, useState } from 'react';
import { Glass } from '../glass/glass';
import { api, type LogEntry } from '../ipc';
import { attempt, open, useSession } from '../lib/state';
import { dayName, duration, timeOfDay } from '../lib/time';

const PAGE = 100;

export function LogScreen() {
  const [entries, setEntries] = useState<LogEntry[]>();
  const [more, setMore] = useState(false);
  const flying = useSession() !== null;

  const read = async (from: LogEntry[]) => {
    const page = await attempt(api.log(from.length));
    if (!page) return;
    setEntries([...from, ...page]);
    setMore(page.length === PAGE);
  };
  // A session that ends while this is open belongs in the list.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above.
  useEffect(() => void read([]), [flying]);

  if (!entries) return null;
  if (entries.length === 0)
    return (
      <div className="centered">
        <Glass className="notice">
          <h1>Your FlightLog is empty</h1>
          <p>Every flight of a minute or more is kept here, on this computer only.</p>
          <button type="button" className="button primary" onClick={() => open('home')}>
            Go to Home
          </button>
        </Glass>
      </div>
    );
  const days = Map.groupBy(entries, (entry) => new Date(entry.startedAt).toDateString());
  return (
    <Glass className="sheet">
      <h1>FlightLog</h1>
      <div className="scroll">
        {[...days].map(([day, flights]) => (
          <section key={day} className="log-day">
            <h2>
              {dayName(flights[0]?.startedAt ?? 0)}
              <span>{duration(flights.reduce((sum, { focusSecs }) => sum + focusSecs, 0))}</span>
            </h2>
            <ul>
              {flights.map((flight) => (
                <li key={flight.id}>
                  <span className="figure">
                    {timeOfDay(flight.startedAt)} – {timeOfDay(flight.endedAt)}
                  </span>
                  <span className="log-task">
                    {flight.task || 'Focus flight'}
                    {flight.flight && (
                      <small>
                        {flight.flight.from.city} to {flight.flight.to.city},{' '}
                        {flight.flight.airlineName} {flight.flight.aircraft}
                        {flight.flownKm !== null && `, ${flight.flownKm.toLocaleString()} km`}
                      </small>
                    )}
                  </span>
                  <span className="quiet">
                    {flight.outcome === 'endedEarly' ? 'Landed early' : ''}
                  </span>
                  <span className="figure">{duration(flight.focusSecs)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {more && (
          <button type="button" className="button" onClick={() => void read(entries)}>
            Show older flights
          </button>
        )}
      </div>
    </Glass>
  );
}
