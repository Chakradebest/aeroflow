import { CalendarClock, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { goalOf } from '../flight/draft';
import { api, type Departure, type Flight, type Plan } from '../ipc';
import { attempt } from '../lib/state';
import { dayName, duration, planSeconds, timeOfDay } from '../lib/time';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const two = (n: number) => String(n).padStart(2, '0');

/** Plans a session that starts by itself. */
export function Schedule({
  task,
  plan,
  flight,
  onDone,
  onCancel,
}: {
  task: string;
  plan: Plan;
  flight: Flight | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  // The next whole quarter that is at least ten minutes away.
  const [first] = useState(() => new Date(Math.ceil((Date.now() + 600_000) / 900_000) * 900_000));
  const [date, setDate] = useState(`${first.getFullYear()}-${two(first.getMonth() + 1)}-${two(first.getDate())}`);
  const [time, setTime] = useState(`${two(first.getHours())}:${two(first.getMinutes())}`);
  const [days, setDays] = useState<number[]>([]);
  const [problem, setProblem] = useState('');
  const at = new Date(`${date}T${time}`).getTime();
  const save = async () => {
    if (!Number.isFinite(at)) return setProblem('Choose a day and a time.');
    try {
      await api.saveDeparture({ id: 0, at, days, task, category: '', plan, flight, missed: false });
      onDone();
    } catch (error) {
      setProblem(String(error));
    }
  };
  return (
    <dialog ref={dialog} className="dialog schedule" aria-labelledby="schedule-title" onClose={onCancel}>
      <h2 id="schedule-title">When does it leave?</h2>
      <div className="row">
        {days.length === 0 && <input type="date" className="field" aria-label="Day" value={date} onChange={(event) => setDate(event.target.value)} />}
        <input type="time" className="field" aria-label="Time" value={time} onChange={(event) => setTime(event.target.value)} />
      </div>
      <fieldset className="weekdays">
        <legend>Repeat every</legend>
        {DAYS.map((name, day) => (
          <label key={name}>
            <input type="checkbox" checked={days.includes(day)} onChange={() => setDays(days.includes(day) ? days.filter((one) => one !== day) : [...days, day].sort())} />
            <span>{name}</span>
          </label>
        ))}
      </fieldset>
      <p className="hint">
        It starts by itself while AeroFlow is open or in the tray. If nobody is there within ten minutes, it counts as
        missed and nothing is logged.
      </p>
      {problem && (
        <p className="warning" role="alert">
          {problem}
        </p>
      )}
      <div className="row end">
        <button type="button" className="button" onClick={() => dialog.current?.close()}>
          Cancel
        </button>
        <button type="button" className="button primary" onClick={() => void save()}>
          Plan it
        </button>
      </div>
    </dialog>
  );
}

const repeats = (days: number[]) =>
  days.length === 7 ? 'every day' : days.join() === '0,1,2,3,4' ? 'on weekdays' : days.map((day) => DAYS[day]).join(', ');

/** What is still to come, for Home. */
export function Departures({ changed }: { changed: unknown }) {
  const [list, setList] = useState<Departure[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: read again when something was planned.
  useEffect(() => {
    const read = () => void attempt(api.departures()).then((found) => found && setList(found));
    read();
    const stop = api.onDepartures(read);
    return () => void stop.then((end) => end());
  }, [changed]);
  if (list.length === 0) return null;
  return (
    <ul className="departures" aria-label="Planned departures">
      {list.slice(0, 4).map((one) => (
        <li key={one.id} data-missed={one.missed}>
          <CalendarClock />
          <span>
            <b>{one.flight ? `${one.flight.from.code} – ${goalOf(one.flight).code}` : one.task || 'Focus session'}</b>
            <small>
              {one.missed ? 'Missed ' : ''}
              {one.days.length ? `${timeOfDay(one.at)} ${repeats(one.days)}` : `${soon(one.at)}, ${timeOfDay(one.at)}`}
              {planSeconds(one.plan) !== null && `, ${duration(planSeconds(one.plan) ?? 0)}`}
            </small>
          </span>
          <button
            type="button"
            className="icon-button"
            aria-label={`Cancel the departure at ${timeOfDay(one.at)}`}
            title="Cancel"
            onClick={() => void attempt(api.deleteDeparture(one.id)).then((found) => found && setList(found))}
          >
            <X />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Like dayName, but it knows tomorrow. */
function soon(ms: number): string {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return new Date(ms).toDateString() === tomorrow.toDateString() ? 'Tomorrow' : dayName(ms);
}
