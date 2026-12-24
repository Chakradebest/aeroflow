/**
 * How an aircraft lies in the air. Its nose doesn't point where it goes: the wing needs an angle to the air
 * to carry it, small when fast, larger when slow. So the pitch is the angle of the path plus that of the wing.
 *
 * The figures are usual ones for each family, from flight crew training material and performance handbooks as they
 * are commonly quoted, rounded to half degrees. A real flight differs by weight, wind and center of gravity.
 */
import type { Flight } from '../ipc';
import { distanceKm, heightAt, profileOf } from './route';

interface Manners {
  /** Pitch in level cruise. */
  cruise: number;
  /** Pitch just after rotation. */
  rotation: number;
  /** Pitch on a 3 degree approach with landing flaps. */
  approach: number;
  /** Standing on its wheels. */
  ground: number;
}
const FAMILIES: [RegExp, Manners][] = [
  [/^ATR/, { cruise: 0, rotation: 10, approach: -1, ground: 0 }],
  [/^A22/, { cruise: 2, rotation: 14, approach: 2.5, ground: 0 }],
  [/^A3[12]/, { cruise: 2, rotation: 15, approach: 2.5, ground: 0 }],
  [/^A33/, { cruise: 2, rotation: 13.5, approach: 3.5, ground: -0.5 }],
  [/^A34/, { cruise: 2.5, rotation: 12.5, approach: 3.5, ground: -0.5 }],
  [/^A35/, { cruise: 1.5, rotation: 13.5, approach: 3, ground: 0 }],
  [/^A38/, { cruise: 1.5, rotation: 12.5, approach: 1.5, ground: 0 }],
  [/^717/, { cruise: 1.5, rotation: 15, approach: 3, ground: 0 }],
  [/^737/, { cruise: 2, rotation: 15, approach: 2.5, ground: -0.5 }],
  [/^747/, { cruise: 2.5, rotation: 12.5, approach: 2, ground: 0 }],
  [/^757/, { cruise: 2, rotation: 15, approach: 2.5, ground: 0 }],
  [/^767/, { cruise: 2, rotation: 15, approach: 2, ground: 0 }],
  [/^777/, { cruise: 1.5, rotation: 14, approach: 2.5, ground: 0 }],
  [/^787/, { cruise: 1.5, rotation: 14, approach: 2.5, ground: 0 }],
];
const USUAL: Manners = { cruise: 2, rotation: 14, approach: 2.5, ground: 0 };
export const mannersOf = (aircraft: string): Manners =>
  FAMILIES.find(([name]) => name.test(aircraft.replace(/^(Airbus|Boeing) /, '')))?.[1] ?? USUAL;

export interface Attitude {
  /** Where the nose points, in degrees above the horizon. */
  pitch: number;
  /** Where the aircraft goes. */
  path: number;
  /** On its wheels. */
  rolling: boolean;
}

const smooth = (from: number, to: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Attitude after `flown` kilometers. */
export function attitudeAt(flight: Pick<Flight, 'from' | 'to' | 'aircraft'>, flown: number): Attitude {
  const profile = profileOf(flight.aircraft, distanceKm(flight.from, flight.to));
  const { cruise, rotation, approach, ground } = mannersOf(flight.aircraft);
  const height = (km: number) => heightAt(profile, km);
  const step = 0.04;
  const path = (Math.atan2(height(flown + step) - height(flown - step), step * 2000) * 180) / Math.PI;
  const up = flown - profile.liftOff;
  const down = profile.touchDown - flown;

  // The angle of the wing: large and slow near the ground, small and fast up high.
  const share = Math.min(1, height(flown) / Math.max(1, profile.top));
  const climbing = mix(mix(rotation - profile.firstClimb, 4, smooth(1, 14, up)), cruise, smooth(0.15, 0.95, share));
  const descending = mix(approach + 3, mix(3.2, cruise, smooth(0.4, 1, share)), smooth(8, 26, down));
  let pitch = path + mix(climbing, descending, smooth(-1, 1, up - down));

  // Rotation begins shortly before the wheels leave the ground.
  if (up < 0.5) pitch = mix(ground, pitch, smooth(-0.32, 0.22, up));
  // Flare: the nose comes up a little more while the descent is broken, then the nose wheel is lowered.
  if (down < 0.45) {
    const flared = approach + 2;
    pitch = down >= 0 ? mix(pitch, flared, smooth(0.45, 0.05, down)) : mix(flared, ground, smooth(0.12, 0.65, -down));
  }
  return { pitch, path, rolling: up <= 0 || down <= 0 };
}
