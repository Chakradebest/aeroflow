/** What sitting in a seat is like on a flight: worked out from the aircraft, the course and the real sun. */
import GEAR from '../aircraft/gear.json';
import { lengthOf, modelOf } from '../aircraft/models';
import { spotsOf } from '../aircraft/skin';
import { subsolarPoint } from '../earth/sun';
import { heading } from '../flight/route';
import type { Flight } from '../ipc';
import { layoutOf, seatById } from './layout';

/** Height of the sun above the horizon and its direction, in degrees. */
export function sunAt(at: Date, lat: number, lon: number): { height: number; direction: number } {
  const rad = Math.PI / 180;
  const sun = subsolarPoint(at);
  const [a, b, d] = [lat * rad, sun.lat * rad, (sun.lon - lon) * rad];
  const height = Math.asin(Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(d));
  const direction = Math.atan2(Math.sin(d) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(d));
  return { height: height / rad, direction: (direction / rad + 360) % 360 };
}

export function seatFacts(flight: Flight, now: number): string[] {
  const layout = layoutOf(flight.airline, flight.aircraft);
  const seat = layout && seatById(layout, flight.seatNumber ?? null);
  if (!seat) return [];
  const facts: string[] = [];
  const model = modelOf(flight.aircraft);
  const left = seat.y > 0;
  const window = seat.kind === 'window';
  const side = left ? 'left' : 'right';
  facts.push(window ? `By the window, on the ${side}.` : seat.kind === 'aisle' ? 'On the aisle.' : 'In the middle.');

  // The main gear stands under the rear half of the wing.
  const legs = (GEAR as Record<string, { legs: { x: number; side: number }[] }>)[model]?.legs;
  const main = legs?.find((leg) => leg.side !== 0);
  const long = lengthOf(flight.aircraft);
  const high = model.startsWith('atr');
  if (window && main) {
    const ahead = (seat.x - (main.x + long * 0.05)) / long;
    if (high) facts.push(Math.abs(ahead) < 0.09 ? 'Under the wing, beside the propeller.' : 'A clear view down, below the wing.');
    else if (Math.abs(ahead) < 0.085) facts.push('Over the wing: part of the view is wing.');
    else facts.push(ahead > 0 ? 'Ahead of the wing: a clear view down.' : 'Behind the wing: you see it bend, and the ground below.');
  }
  const { engines } = spotsOf(model);
  const front = Math.max(...engines.map(([lip = 0]) => lip), -99);
  if (engines.length) facts.push(seat.x > front + 2 ? 'Quieter: the engines are behind you.' : 'Louder: the engines are beside you or ahead.');

  const sun = sunAt(new Date(now), flight.from.lat, flight.from.lon);
  if (window && !flight.mystery) {
    if (sun.height < -2) facts.push('It is dark at departure.');
    else {
      const off = (((sun.direction - heading(flight.from, flight.to)) % 360) + 540) % 360 - 180;
      if (Math.abs(off) < 20 || Math.abs(off) > 160) facts.push('The sun stands ahead or behind at departure.');
      else facts.push((off < 0) === left ? 'The sun is on your side at departure.' : 'The sun is on the other side at departure.');
    }
  }
  return facts;
}
