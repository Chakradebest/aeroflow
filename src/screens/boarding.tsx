import { CalendarClock, PlaneTakeoff } from 'lucide-react';
import { useState } from 'react';
import { seatFacts } from '../cabin/seat-facts';
import { Barcode } from '../components/barcode';
import { useTear } from '../components/tear';
import { cabinName, goalOf, SEATS } from '../flight/draft';
import { Toolbar } from '../glass/toolbar';
import { api, type Flight, type Plan } from '../ipc';
import { attempt, open } from '../lib/state';
import { duration, planSeconds, timeOfDay } from '../lib/time';
import { useNow } from '../lib/use-now';
import { Schedule } from './schedule';
import { playMoment, playRip } from '../sound/touch';

/** Tearing off the stub, in milliseconds, at full motion. */
const TEAR = 1100;

export function Boarding({
  flight,
  plan,
  task,
  onBack,
}: {
  flight: Flight;
  plan: Plan;
  task: string;
  onBack: () => void;
}) {
  const [torn, setTorn] = useState(false);
  const [later, setLater] = useState(false);
  const [opened] = useState(() => Date.now());
  /** `byHand`: the stub is off already, so only the pass has to leave. */
  const board = async (byHand = false) => {
    if (torn) return;
    setTorn(true);
    playMoment('board');
    if (!byHand) for (let i = 0; i < 9; i++) setTimeout(() => playRip(i / 9), i * 28);
    const motion = Number(document.documentElement.style.getPropertyValue('--motion') || 1);
    await new Promise((done) => setTimeout(done, (byHand ? 900 : TEAR) * motion));
    // The time starts now, not when the button was pressed.
    if (await attempt(api.start(task, '', plan, flight))) open('flight');
    else setTorn(false);
  };
  return (
    <div className="boarding" data-torn={torn}>
      <BoardingPass {...{ flight, plan, task }} onTorn={() => void board(true)} />
      <ul className="seat-facts" aria-label="Your seat">
        {seatFacts(flight, opened).map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
      </ul>
      <Toolbar className="flight-bar" label="Boarding">
        <button type="button" className="button primary large" disabled={torn} onClick={() => void board()}>
          <PlaneTakeoff />
          Board and take off
        </button>
        <button type="button" className="button quiet large" disabled={torn} onClick={() => setLater(true)}>
          <CalendarClock />
          Leave later
        </button>
        <button type="button" className="button quiet large" disabled={torn} onClick={onBack}>
          Change
        </button>
      </Toolbar>
      {later && <Schedule {...{ flight, plan, task }} onDone={() => open('home')} onCancel={() => setLater(false)} />}
    </div>
  );
}

function BoardingPass({ flight, plan, task, onTorn }: { flight: Flight; plan: Plan; task: string; onTorn: () => void }) {
  const tear = useTear(onTorn);
  const now = useNow();
  const secs = planSeconds(plan) ?? 0;
  const to = goalOf(flight);
  const { from, number, aircraft, airlineName, airline } = flight;
  const cabin = cabinName(airline, flight.cabin);
  const date = new Date(now).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return (
    <article className="pass" aria-label={`Boarding pass, ${from.city} to ${to.city}`}>
      <div className="pass-main">
        <header>
          <b>{airlineName}</b>
          <span>Boarding pass</span>
        </header>
        <div className="pass-route">
          <End code={from.code} city={from.city} />
          <svg viewBox="0 0 200 40" aria-hidden="true">
            <path d="M4 34 Q100 -14 196 34" />
            <circle cx="4" cy="34" r="3.5" />
            <circle cx="196" cy="34" r="3.5" />
          </svg>
          <End code={to.code} city={to.city} />
        </div>
        <dl className="pass-facts">
          <Fact label="Flight">{number}</Fact>
          <Fact label="Date">{date}</Fact>
          <Fact label="Departs">{timeOfDay(now)}</Fact>
          <Fact label="Lands">{timeOfDay(now + secs * 1000)}</Fact>
          <Fact label="Aircraft">{aircraft}</Fact>
          <Fact label="Cabin">{cabin}</Fact>
          <Fact label="Seat">{flight.seatNumber ?? SEATS[flight.seat]}</Fact>
          <Fact label="Duration">{duration(secs)}</Fact>
        </dl>
        <footer>
          <span>{task || 'Focus flight'}</span>
          <small>Times are yours, not the destination's. A virtual flight, not a ticket.</small>
        </footer>
      </div>
      <div className="pass-stub" {...tear}>
        <span className="pass-hint" aria-hidden="true">
          Tear to board
        </span>
        <b>
          {from.code} – {to.code}
        </b>
        <dl>
          <Fact label="Flight">{number}</Fact>
          <Fact label="Seat">{flight.seatNumber ?? SEATS[flight.seat]}</Fact>
          <Fact label="Cabin">{cabin}</Fact>
        </dl>
        <Barcode text={number} />
      </div>
    </article>
  );
}

const End = ({ code, city }: { code: string; city: string }) => (
  <div>
    <strong>{code}</strong>
    <span>{city}</span>
  </div>
);

const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);
