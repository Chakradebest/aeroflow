import type { Cabin } from '../ipc';

/** Colors of the cabins and of their light. They resemble the airlines', without logos. Approximate. */
export interface Colors {
  seat: string;
  head: string;
  floor: string;
  /** Mood lighting, lamps and small details. */
  accent: string;
  wood: string;
}

const COLORS: Record<string, Colors> = {
  KL: { seat: '#1b4a7c', head: '#5d6e80', floor: '#23344a', accent: '#5cc2ff', wood: '#a38a6d' },
  AF: { seat: '#1c2647', head: '#8f2632', floor: '#23283a', accent: '#8fb1ff', wood: '#a88f76' },
  DL: { seat: '#1f2c4a', head: '#41506b', floor: '#2b3242', accent: '#7aa7ff', wood: '#7a5b42' },
  AI: { seat: '#5a2340', head: '#96353f', floor: '#3b2430', accent: '#ffb878', wood: '#8a6440' },
  SQ: { seat: '#4d3d33', head: '#8a6b4c', floor: '#33302f', accent: '#ffcf8c', wood: '#6b4a32' },
  EK: { seat: '#9c8567', head: '#c8b592', floor: '#5a4b3b', accent: '#ffd79a', wood: '#7b4f2c' },
  AA: { seat: '#3b4552', head: '#5b6675', floor: '#2b3038', accent: '#83b6ff', wood: '#6f675e' },
  XC: { seat: '#333a44', head: '#a8202f', floor: '#2a2d33', accent: '#ff9d8a', wood: '#80705f' },
  CD: { seat: '#333a44', head: '#a8202f', floor: '#2a2d33', accent: '#ff9d8a', wood: '#80705f' },
  OR: { seat: '#2c6288', head: '#5ea6cc', floor: '#273a49', accent: '#7fd4ff', wood: '#9a8064' },
  BY: { seat: '#2c6288', head: '#5ea6cc', floor: '#273a49', accent: '#7fd4ff', wood: '#9a8064' },
  '6E': { seat: '#1d2b63', head: '#3f55a8', floor: '#232a42', accent: '#8ea6ff', wood: '#80705f' },
  LH: { seat: '#26344e', head: '#65707e', floor: '#30353e', accent: '#ffc27a', wood: '#7f6650' },
};
export const colorsOf = (airline: string): Colors => COLORS[airline] ?? (COLORS.KL as Colors);

export type Mood = 'day' | 'evening' | 'night';
/** In flight the cabin's light goes with the sun. */
export const moodUnder = (height: number): Mood => (height > 7 ? 'day' : height > -7 ? 'evening' : 'night');
/** Where the sun stands in a cabin that is only looked at. */
export const SUN_IN: Record<Mood, { height: number; direction: number }> = {
  day: { height: 31, direction: 127 }, evening: { height: 5, direction: 115 }, night: { height: -24, direction: 127 },
};
export const MOODS: Record<Mood, { label: string; lamp: string; lamps: number; mood: number; screens: number }> = {
  day: { label: 'Day', lamp: '#ffeedb', lamps: 0.86, mood: 0.10, screens: 1 },
  evening: { label: 'Evening', lamp: '#ffc68c', lamps: 0.5, mood: 0.8, screens: 0.85 },
  night: { label: 'Night', lamp: '#8fa4d8', lamps: 0.05, mood: 0.42, screens: 0.5 },
};

/**
 * How the windows are darkened. The 787 has no shades: its glass tints itself. In business and first class of newer
 * wide-bodies a sheer shade comes down first and then a dark one, at the press of a button. All others are pulled by hand.
 */
export type ShadeKind = 'pull' | 'sheer' | 'tint';
export const shadeKind = (aircraft: string, cabin?: Cabin): ShadeKind =>
  /787/.test(aircraft) ? 'tint' : /A350|A380|777/.test(aircraft) && (cabin === 'first' || cabin === 'business') ? 'sheer' : 'pull';

/** What can be chosen, from open to shut. */
export const SHADES: Record<ShadeKind, { label: string; steps: [string, string, string] }> = {
  pull: { label: 'Window shades', steps: ['Up', 'Half', 'Down'] },
  sheer: { label: 'Window shades', steps: ['Up', 'Sheer', 'Dark'] },
  tint: { label: 'Window tint', steps: ['Clear', 'Dim', 'Dark'] },
};
