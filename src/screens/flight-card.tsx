import { cabinName, goalOf, seatName } from '../flight/draft';
import { type Stage, statusAt } from '../flight/route';
import { Glass } from '../glass/glass';
import type { Flight } from '../ipc';

const STAGES: Record<Stage, string> = {
  departure: 'Taking off',
  climb: 'Climbing',
  cruise: 'Cruising',
  descent: 'Descending',
  arrival: 'Landing',
};

/** Where the virtual flight is. `share` runs from 0 to 1. */
export function FlightCard({ flight, share }: { flight: Flight; share: number }) {
  const status = statusAt(flight, share);
  const goal = goalOf(flight);
  return (
    <Glass className="flight-card">
      <div className="flight-card-route">
        <strong>{flight.from.code}</strong>
        <progress max={1} value={share} aria-label={`${flight.from.city} to ${goal.city}`} />
        <strong>{goal.code}</strong>
      </div>
      <p className="flight-card-stage">
        {STAGES[status.stage]}
        {status.altitude > 0 && ` at ${status.altitude.toLocaleString()} m`}
      </p>
      <p className="hint figure">
        {flight.mystery ? `${Math.round(status.flownKm).toLocaleString()} km from ${flight.from.city}` : `${Math.round(status.leftKm).toLocaleString()} km to ${goal.city}`}
      </p>
      <p className="hint">
        {flight.airlineName} {flight.number}, {flight.aircraft}
        <br />
        {cabinName(flight.airline, flight.cabin)}, {seatName(flight)}
      </p>
    </Glass>
  );
}
