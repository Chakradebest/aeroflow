import { cabinName, SEATS } from '../flight/draft';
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
  return (
    <Glass className="flight-card">
      <div className="flight-card-route">
        <strong>{flight.from.code}</strong>
        <progress max={1} value={share} aria-label={`${flight.from.city} to ${flight.to.city}`} />
        <strong>{flight.to.code}</strong>
      </div>
      <p className="flight-card-stage">
        {STAGES[status.stage]}
        {status.altitude > 0 && ` at ${status.altitude.toLocaleString()} m`}
      </p>
      <p className="hint figure">
        {Math.round(status.leftKm).toLocaleString()} km to {flight.to.city}
      </p>
      <p className="hint">
        {flight.airlineName} {flight.number}, {flight.aircraft}
        <br />
        {cabinName(flight.airline, flight.cabin)}, {SEATS[flight.seat].toLowerCase()} seat
      </p>
    </Glass>
  );
}
