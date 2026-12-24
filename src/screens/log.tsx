import { CalendarDays, Download, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Confirm } from '../components/controls';
import { cabinName, seatName } from '../flight/draft';
import { Glass } from '../glass/glass';
import { api, type LogEntry } from '../ipc';
import { dayKey, type Filter, matches, NO_FILTER } from '../lib/insights';
import { attempt, open } from '../lib/state';
import { dayName, duration, timeOfDay } from '../lib/time';
import { useLog } from '../lib/use-log';
import { OWN_CABIN, SILENT } from '../sound/library';

/** Drawn at once. Thousands of lines would make scrolling slow. */
const PAGE = 100;

export function LogScreen() {
  const [log, read] = useLog();
  const [filter, setFilter] = useState<Filter>(NO_FILTER);
  const [shown, setShown] = useState(PAGE);
  const [calendar, setCalendar] = useState(false);
  const [deleting, setDeleting] = useState<LogEntry>();
  const [said, setSaid] = useState('');
  const found = useMemo(() => (log ?? []).filter((entry) => matches(entry, filter)), [log, filter]);

  if (!log) return null;
  if (log.length === 0)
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
  const names = (of: (entry: LogEntry) => string | undefined) =>
    [...new Set(log.map(of).filter((name) => name !== undefined))].sort();
  const narrow = (change: Partial<Filter>) => {
    setFilter({ ...filter, ...change });
    setShown(PAGE);
  };
  const save = async (table: boolean) => {
    if (await attempt(api.exportLog(table))) setSaid('FlightLog exported.');
  };
  const days = byDay(found.slice(0, shown));
  const filtered = Object.values(filter).some(Boolean);
  return (
    <Glass className="sheet log">
      <div className="sheet-head">
        <h1>FlightLog</h1>
        <span className="row">
          <button type="button" className="button quiet" aria-pressed={calendar} onClick={() => setCalendar(!calendar)}>
            <CalendarDays />
            Calendar
          </button>
          <button type="button" className="button quiet" onClick={() => void save(true)} title="For Excel and other spreadsheets">
            <Download />
            Table
          </button>
          <button type="button" className="button quiet" onClick={() => void save(false)} title="For other programs">
            <Download />
            JSON
          </button>
        </span>
      </div>
      <div className="log-filters">
        <div className="airport-box">
          <Search />
          <input
            aria-label="Search your flights"
            placeholder="Task, city, airline, seat"
            value={filter.text}
            onChange={(event) => narrow({ text: event.target.value })}
          />
        </div>
        <Choice label="Airline" all="All airlines" options={names(({ flight }) => flight?.airlineName)} value={filter.airline} onChange={(airline) => narrow({ airline })} />
        <Choice label="Aircraft" all="All aircraft" options={names(({ flight }) => flight?.aircraft)} value={filter.aircraft} onChange={(aircraft) => narrow({ aircraft })} />
        <select
          className="field"
          aria-label="Outcome"
          value={filter.outcome}
          onChange={(event) => narrow({ outcome: event.target.value as Filter['outcome'] })}
        >
          <option value="">Any ending</option>
          <option value="completed">Completed</option>
          <option value="endedEarly">Landed early</option>
        </select>
      </div>
      {calendar && <Calendar log={log} day={filter.day} onDay={(day) => narrow({ day })} />}
      {(filtered || said) && (
        <p className="hint log-found" aria-live="polite">
          {said || `${found.length} of ${log.length} flights, ${duration(found.reduce((sum, { focusSecs }) => sum + focusSecs, 0))}.`}{' '}
          {filtered && (
            <button type="button" className="link" onClick={() => narrow(NO_FILTER)}>
              Show all
            </button>
          )}
        </p>
      )}
      <div className="scroll">
        {found.length === 0 && <p className="quiet">No flight matches.</p>}
        {[...days].map(([day, flights]) => (
          <section key={day} className="log-day">
            <h2>
              {dayName(flights[0]?.startedAt ?? 0)}
              <span>{duration(flights.reduce((sum, { focusSecs }) => sum + focusSecs, 0))}</span>
            </h2>
            <ul>
              {flights.map((entry) => (
                <Line key={entry.id} entry={entry} onDelete={() => setDeleting(entry)} />
              ))}
            </ul>
          </section>
        ))}
        {found.length > shown && (
          <button type="button" className="button" onClick={() => setShown(shown + PAGE)}>
            Show older flights
          </button>
        )}
      </div>
      {deleting && (
        <Confirm
          title="Delete this flight?"
          body={`${deleting.task || 'Focus flight'}, ${duration(deleting.focusSecs)}. It also disappears from your statistics.`}
          action="Delete"
          cancel="Keep it"
          onConfirm={() => {
            setDeleting(undefined);
            void attempt(api.deleteEntry(deleting.id)).then(read);
          }}
          onCancel={() => setDeleting(undefined)}
        />
      )}
    </Glass>
  );
}

/** In the order they come. */
function byDay(entries: LogEntry[]) {
  const days = new Map<string, LogEntry[]>();
  for (const entry of entries) {
    const day = dayKey(entry.startedAt);
    days.set(day, [...(days.get(day) ?? []), entry]);
  }
  return days;
}

function Choice({ label, all, options, value, onChange }: { label: string; all: string; options: string[]; value: string; onChange: (value: string) => void }) {
  if (options.length < 2) return null;
  return (
    <select className="field" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{all}</option>
      {options.map((option) => (
        <option key={option}>{option}</option>
      ))}
    </select>
  );
}

function Line({ entry, onDelete }: { entry: LogEntry; onDelete: () => void }) {
  const { flight } = entry;
  const sound = flight?.sound;
  return (
    <li>
      <span className="figure">
        {timeOfDay(entry.startedAt)} – {timeOfDay(entry.endedAt)}
      </span>
      <span className="log-task">
        {entry.task || 'Focus flight'}
        {flight && (
          <small>
            {flight.from.city} to {flight.to.city}, {flight.airlineName} {flight.aircraft}
            {entry.flownKm !== null && `, ${entry.flownKm.toLocaleString()} km`}
            <br />
            {flight.number}, {cabinName(flight.airline, flight.cabin)}, {seatName(flight)}
            {sound && `, ${sound === OWN_CABIN ? 'cabin sound' : sound === SILENT ? 'no sound' : sound}`}
          </small>
        )}
      </span>
      <span className="quiet">{entry.outcome === 'endedEarly' ? 'Landed early' : ''}</span>
      <span className="figure">{duration(entry.focusSecs)}</span>
      <button type="button" className="icon-button" aria-label={`Delete ${entry.task || 'this flight'}`} title="Delete" onClick={onDelete}>
        <Trash2 />
      </button>
    </li>
  );
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** One month. Days are darker the more was done on them. */
function Calendar({ log, day, onDay }: { log: LogEntry[]; day: string; onDay: (day: string) => void }) {
  const [month, setMonth] = useState(() => {
    const now = day ? new Date(`${day}T12:00`) : new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const secs = useMemo(() => {
    const found = new Map<string, number>();
    for (const { startedAt, focusSecs } of log) found.set(dayKey(startedAt), (found.get(dayKey(startedAt)) ?? 0) + focusSecs);
    return found;
  }, [log]);
  const move = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const first = (month.getDay() + 6) % 7;
  const most = Math.max(3600, ...secs.values());
  return (
    <div className="calendar">
      <div className="calendar-head">
        <button type="button" className="button quiet" onClick={() => move(-1)}>
          Earlier
        </button>
        <b>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b>
        <button type="button" className="button quiet" disabled={month.getTime() + 32 * 86_400_000 > Date.now()} onClick={() => move(1)}>
          Later
        </button>
      </div>
      <div className="calendar-days">
        {WEEKDAYS.map((name) => (
          <span key={name} className="quiet">
            {name}
          </span>
        ))}
        {Array.from({ length: count }, (_, i) => {
          const key = dayKey(new Date(month.getFullYear(), month.getMonth(), i + 1, 12).getTime());
          const done = secs.get(key) ?? 0;
          return (
            <button
              key={key}
              type="button"
              disabled={!done}
              aria-pressed={key === day}
              aria-label={`${key}, ${duration(done)}`}
              title={done ? duration(done) : undefined}
              style={{ gridColumnStart: i === 0 ? first + 1 : undefined, '--much': `${done ? 18 + (done / most) * 62 : 0}%` } as React.CSSProperties}
              onClick={() => onDay(key === day ? '' : key)}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}

