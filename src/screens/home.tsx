import { ArrowRight, PlaneTakeoff } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { goalOf } from '../flight/draft';
import { Figures } from '../components/figures';
import { Glass } from '../glass/glass';
import { api, type Session, type Summary } from '../ipc';
import { attempt, change, open, usePreferences, useSession } from '../lib/state';
import {
  clock,
  clockSeconds,
  dayName,
  duration,
  planSeconds,
  timeOfDay,
  zulu,
} from '../lib/time';
import { useNow } from '../lib/use-now';
import { AwayNotice } from './flight';
import { PlanPicker } from './plan-picker';
import { Departures, Schedule } from './schedule';

export function HomeScreen() {
  const session = useSession();
  return (
    <div className="home">
      <Welcome />
      <Today />
      {session ? <Aloft session={session} /> : <QuickStart />}
    </div>
  );
}

function greeting(hour: number) {
  if (hour < 5) return 'Good night';
  if (hour < 12) return 'Good morning';
  return hour < 18 ? 'Good afternoon' : 'Good evening';
}

function Welcome() {
  const now = new Date(useNow());
  const { name } = usePreferences();
  return (
    <section className="welcome">
      <h1>
        {greeting(now.getHours())}
        {name && `, ${name}`}
      </h1>
      <p className="welcome-date">
        {now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
      </p>
      <p className="welcome-clock">
        <time>
          <Figures>{timeOfDay(now.getTime())}</Figures>
        </time>
        <span title="Coordinated universal time, as pilots use">
          <Figures>{zulu(now)}</Figures>
        </span>
      </p>
    </section>
  );
}

function QuickStart() {
  const { quickPlan } = usePreferences();
  const [task, setTask] = useState('');
  const [later, setLater] = useState(false);
  const now = useNow();
  const total = planSeconds(quickPlan);
  const start = async (event: FormEvent) => {
    event.preventDefault();
    if (await attempt(api.start(task, '', quickPlan))) open('flight');
  };
  return (
    <Glass className="quick-start">
      <form onSubmit={start}>
        <label className="quick-task">
          <span className="visually-hidden">What are you working on?</span>
          <input
            value={task}
            maxLength={120}
            placeholder="What are you working on?"
            onChange={(event) => setTask(event.target.value)}
          />
        </label>
        <PlanPicker plan={quickPlan} onChange={(plan) => change({ quickPlan: plan })} />
        <div className="quick-go">
          <p>
            {total === null ? (
              'Counts up until you land.'
            ) : (
              <>
                Lands at <b>{timeOfDay(now + total * 1000)}</b>
                {quickPlan.kind !== 'countdown' && `, after ${duration(total)}`}
              </>
            )}
          </p>
          <button type="button" className="link plan-link" onClick={() => open('create')}>
            Choose a destination
          </button>
          <button type="button" className="link" onClick={() => setLater(true)}>
            Start later
          </button>
          <button type="submit" className="button primary large">
            <PlaneTakeoff />
            Take off
          </button>
        </div>
      </form>
      <Departures changed={later} />
      {later && <Schedule task={task} plan={quickPlan} flight={null} onDone={() => setLater(false)} onCancel={() => setLater(false)} />}
    </Glass>
  );
}

/** Takes the place of quick start while a session is in progress. */
function Aloft({ session }: { session: Session }) {
  const paused = session.pausedAt !== null;
  const now = useNow(!paused);
  return (
    <Glass className="quick-start aloft">
      <div>
        <h2>{session.task || 'Focus flight'}</h2>
        <p className="quiet">
          {paused ? 'On hold' : 'In the air'}
          {session.flight && `, ${session.flight.from.city} to ${goalOf(session.flight).city}`}
        </p>
      </div>
      <time className="aloft-clock">
        <Figures>{clock(clockSeconds(session, now))}</Figures>
      </time>
      {session.interrupted ? (
        <AwayNotice session={session} />
      ) : (
        <button type="button" className="button primary large" onClick={() => open('flight')}>
          {paused ? 'Resume flight' : 'Back to your flight'}
          <ArrowRight />
        </button>
      )}
    </Glass>
  );
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function Today() {
  const { dailyGoal, weeklyGoal } = usePreferences();
  // Read again whenever a session starts or ends.
  const flying = useSession() !== null;
  const [summary, setSummary] = useState<Summary>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above.
  useEffect(() => {
    void attempt(api.summary()).then((found) => found && setSummary(found));
  }, [flying]);
  if (!summary) return <Glass className="today" aria-busy="true" />;

  const { stats, recent } = summary;
  const goal = dailyGoal * 60;
  const today = (new Date().getDay() + 6) % 7;
  const week = stats.weekSecs.reduce((sum, secs) => sum + secs, 0);
  const tallest = Math.max(goal, ...stats.weekSecs);
  return (
    <Glass className="today">
      <section>
        <h2>Today</h2>
        <p className="today-figure">
          <b>{duration(stats.todaySecs)}</b> of {duration(goal)}
        </p>
        <progress max={goal} value={Math.min(stats.todaySecs, goal)} aria-label="Daily goal" />
        <p className="hint">
          {stats.todaySecs >= goal
            ? 'Daily goal reached.'
            : `${duration(goal - stats.todaySecs + 59)} to go.`}
          {stats.streak > 1 && ` ${stats.streak} days in a row.`}
        </p>
      </section>
      <section>
        <h2>This week</h2>
        <p className="today-figure">
          <b>{duration(week)}</b> of {duration(weeklyGoal * 60)}
        </p>
        <ol className="week">
          {stats.weekSecs.map((secs, day) => (
            <li
              key={DAYS[day]}
              data-today={day === today}
              aria-label={`${DAYS[day]}: ${duration(secs)}`}
              title={duration(secs)}
            >
              <i style={{ height: `${(secs / tallest) * 100}%` }} />
              <span aria-hidden="true">{DAYS[day]}</span>
            </li>
          ))}
        </ol>
      </section>
      <section className="recent">
        <h2>Recent flights</h2>
        {recent.length === 0 ? (
          <p className="hint">Your first one will be listed here.</p>
        ) : (
          <>
            <ul>
              {recent.map((entry) => (
                <li key={entry.id}>
                  <span>
                    <b>{entry.task || 'Focus flight'}</b>
                    <small>
                      {dayName(entry.startedAt)}
                      {entry.flight && `, ${entry.flight.from.code} – ${entry.flight.to.code}`}
                    </small>
                  </span>
                  <span className="figure">{duration(entry.focusSecs)}</span>
                </li>
              ))}
            </ul>
            <button type="button" className="link" onClick={() => open('log')}>
              Open FlightLog
            </button>
          </>
        )}
      </section>
    </Glass>
  );
}
