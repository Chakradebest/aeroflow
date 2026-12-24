/**
 * Where the doors of each type are, in meters behind the nose, and how long its fuselage is. Read from the
 * models, which were laid over the makers' own drawings (tools/aircraft/compare.py), so good to about 0.2 m.
 * Doors that the drawings of the models leave out were worked out from the next size of the same family.
 * Exits over the wing are not listed: nobody boards through those.
 */
import type { ShellName } from './layout';

export interface DeckPlan {
  shell: ShellName;
  /** Above the middle line of the fuselage. */
  floor: number;
  doors: number[];
  /** Where the cabin begins, if not at the first door, and ends, if not at the last. */
  from?: number;
  to?: number;
  name?: string;
}
export interface HullPlan extends DeckPlan {
  long: number;
  /** Seats side by side in Economy. */
  economy: number[];
  upper?: DeckPlan;
}

const a320 = { shell: 'a320', floor: -0.78, economy: [3, 3] } as const;
const b737 = { shell: '737', floor: -0.78, economy: [3, 3] } as const;
const b767 = { shell: '767', floor: -0.85, economy: [2, 3, 2] } as const;
const a330 = { shell: 'a330', floor: -0.75, economy: [2, 4, 2] } as const;
const a350 = { shell: 'a350', floor: -0.75, economy: [3, 3, 3] } as const;
const b787 = { shell: '787', floor: -0.75, economy: [3, 3, 3] } as const;
const b777 = { shell: '777', floor: -0.8, economy: [3, 4, 3] } as const;
const b747 = { shell: '747', floor: -1.2, economy: [3, 4, 3], from: 3.2 } as const;
const up747 = { shell: '747up', floor: 1.35, name: 'Upper deck', from: 9.2 } as const;

const PLANS: Record<string, Omit<HullPlan, 'economy' | 'upper'> & { economy: readonly number[]; upper?: DeckPlan }> = {
  'atr-72-600': { shell: 'atr', floor: -0.85, economy: [2, 2], long: 26.8, doors: [4.7, 20.4] },
  '717-200': { shell: '717', floor: -0.75, economy: [2, 3], long: 34.4, doors: [3.95, 26.2] },
  'a220-100': { shell: 'a220', floor: -0.78, economy: [2, 3], long: 35.2, doors: [5.1, 26.5] },
  'a220-300': { shell: 'a220', floor: -0.78, economy: [2, 3], long: 38.8, doors: [5.1, 30.1] },
  'a318-100': { ...a320, long: 31.8, doors: [5.2, 23.7] },
  'a319-100': { ...a320, long: 34, doors: [5.2, 26.1] },
  'a320-200': { ...a320, long: 37.8, doors: [5.2, 29.85] },
  a320neo: { ...a320, long: 37.8, doors: [5.2, 29.85] },
  'a321-200': { ...a320, long: 44.6, doors: [5.15, 14.05, 25.2, 36.8] },
  // The newer layout of the A321neo has exits over the wing in place of the second doors.
  a321neo: { ...a320, long: 44.6, doors: [5.15, 36.8] },
  '737-700': { ...b737, long: 32.4, doors: [5.4, 26.2] },
  '737-800': { ...b737, long: 38.2, doors: [5.35, 32.05] },
  '737-900': { ...b737, long: 40.4, doors: [5.2, 34.5] },
  '737-max-8': { ...b737, long: 39.2, doors: [5.15, 32.05] },
  '737-max-9': { ...b737, long: 41.8, doors: [5.1, 34.65] },
  '757-200': { ...b737, long: 46, doors: [5.15, 13.9, 37.4] },
  '757-300': { ...b737, long: 53, doors: [5.05, 13.8, 44.4] },
  '767-300er': { ...b767, long: 53.8, doors: [5.65, 42.5] },
  '767-400er': { ...b767, long: 60.2, doors: [5.55, 48.9] },
  'a330-200': { ...a330, long: 57.2, doors: [5.9, 14.75, 32.7, 45.6] },
  'a330-300': { ...a330, long: 61.8, doors: [5.7, 17.75, 35.4, 50.7] },
  'a330-900': { ...a330, long: 61.8, doors: [5.7, 17.75, 35.4, 50.7] },
  'a340-300': { ...a330, long: 63, doors: [6, 17.85, 35.95, 50.8] },
  'a350-900': { ...a350, long: 65.4, doors: [6.75, 18.8, 37.95, 52.6] },
  'a350-1000': { ...a350, long: 72.4, doors: [6.8, 22.75, 42, 60] },
  '787-8': { ...b787, long: 56.2, doors: [6.2, 15.3, 32.4, 44] },
  '787-9': { ...b787, long: 62, doors: [6.2, 18.5, 35.7, 49.8] },
  '787-10': { ...b787, long: 67.6, doors: [6.3, 21.6, 38.9, 55.5] },
  '777-200er': { ...b777, long: 63.2, doors: [7.2, 17.75, 37.2, 50.3] },
  '777-200lr': { ...b777, long: 63.2, doors: [7.2, 17.75, 37.2, 50.3] },
  '777-300er': { ...b777, long: 73.6, doors: [7.3, 17.9, 33.5, 47.6, 60.7] },
  '747-400': { ...b747, long: 68.6, doors: [9.55, 18.65, 30.6, 40.25, 54.85], upper: { ...up747, doors: [15.25], to: 23.2 } },
  '747-8i': { ...b747, long: 74.4, doors: [9.4, 22.6, 34.5, 44.2, 60.2], upper: { ...up747, doors: [15.2], to: 28.6 } },
  'a380-800': {
    shell: 'a380', floor: -1.25, economy: [3, 4, 3], long: 70.6, doors: [6.6, 16.65, 32.9, 45.1, 54],
    upper: { shell: 'a380up', floor: 1.6, name: 'Upper deck', doors: [21.2, 40.6, 49.5], from: 8.6 },
  },
};

export const hullOf = (model: string): HullPlan | undefined => PLANS[model] as HullPlan | undefined;
