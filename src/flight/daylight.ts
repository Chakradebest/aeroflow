/** Which time of day it is outside: the real one at the aircraft, or one that was chosen. */
import { subsolarPoint } from '../earth/sun';
import type { Preferences } from '../ipc';

export type Daytime = Preferences['daytime'];

export const DAYTIMES: { value: Daytime; label: string }[] = [
  { value: 'live', label: 'Real time' },
  { value: 'morning', label: 'Morning' },
  { value: 'day', label: 'Day' },
  { value: 'sunset', label: 'Sunset' },
  { value: 'night', label: 'Night' },
];

/** How high the sun stands, in degrees, and whether that is before noon. */
const WISHES: Record<Exclude<Daytime, 'live'>, { height: number; before: boolean }> = {
  morning: { height: 11, before: true },
  day: { height: 42, before: true },
  sunset: { height: 4.5, before: false },
  night: { height: -24, before: false },
};

/** The moment nearest to `now` at which the sun stands there as wished, or as close to it as it gets that day. */
export function momentOf(wish: Daytime, lon: number, lat: number, now: Date): Date {
  if (wish === 'live') return now;
  const { height, before } = WISHES[wish];
  const rad = Math.PI / 180;
  const cosOn = (day: Date) => {
    const { lat: over } = subsolarPoint(day);
    return (Math.sin(height * rad) - Math.sin(lat * rad) * Math.sin(over * rad)) / (Math.cos(lat * rad) * Math.cos(over * rad));
  };
  // A bright day in a northern winter, or a dark night in its summer, is only found half a year away.
  const other = new Date(now.getTime() + 182 * 86_400_000);
  const date = Math.abs(cosOn(now)) > Math.max(1, Math.abs(cosOn(other))) || (Math.abs(cosOn(now)) > 1 && Math.abs(cosOn(other)) <= 1) ? other : now;
  const sun = subsolarPoint(date);
  const cos = cosOn(date);
  const angle = Math.acos(Math.max(-1, Math.min(1, cos))) / rad;
  // The sun has to stand this far east or west of the place. It moves west by 15 degrees an hour.
  const goal = lon + (before ? angle : -angle);
  const far = (((sun.lon - goal) % 360) + 540) % 360 - 180;
  return new Date(date.getTime() + (far / 15) * 3_600_000);
}
