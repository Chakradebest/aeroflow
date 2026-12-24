import { AIRCRAFT_SOUNDS } from './synth';

export interface Sound {
  id: string;
  label: string;
  hint: string;
}
/** Volumes in percent, by sound. What isn't in it is silent. */
export type Mix = Record<string, number>;

export const NATURE: Sound[] = [
  { id: 'white', label: 'White noise', hint: 'Every frequency equally loud. Masks speech best' },
  { id: 'pink', label: 'Pink noise', hint: 'Softer at the top, like steady rain' },
  { id: 'brown', label: 'Brown noise', hint: 'Deep and warm' },
  { id: 'rain', label: 'Rain', hint: 'Steady, with single drops' },
  { id: 'thunder', label: 'Thunder', hint: 'Far away, over light rain' },
  { id: 'ocean', label: 'Ocean', hint: 'Slow waves on sand' },
  { id: 'wind', label: 'Wind', hint: 'Rising and falling' },
  { id: 'forest', label: 'Forest', hint: 'Leaves and a few birds' },
  { id: 'fire', label: 'Fireplace', hint: 'Low flames that crackle' },
  { id: 'night', label: 'Night', hint: 'Crickets, further and nearer' },
];
export const CABINS: Sound[] = Object.entries(AIRCRAFT_SOUNDS).map(([id, { label }]) => ({ id: `aircraft:${id}`, label, hint: '' }));
export const SOUNDS = [...CABINS, ...NATURE];
export const labelOf = (id: string) => SOUNDS.find((sound) => sound.id === id)?.label ?? id;

/** The cabin sound that belongs to a type: "Boeing 787-9" to "aircraft:787". */
export function cabinSound(aircraft: string): string {
  const type = aircraft.replace(/^(Airbus|Boeing) /, '');
  const found = [
    [/^A35/, 'a350'], [/^A38/, 'a380'], [/^A3[34]/, 'a330'], [/^A3[12]/, 'a320'], [/^A22/, 'a220'],
    [/^737/, '737'], [/^777/, '777'], [/^787/, '787'], [/^747/, '747'], [/^7[56]7/, '767'], [/^717/, '717'], [/^ATR/, 'atr'],
  ] as const;
  return `aircraft:${found.find(([name]) => name.test(type))?.[1] ?? 'a320'}`;
}

export const PRESETS: { name: string; mix: Mix }[] = [
  { name: 'Night flight', mix: { 'aircraft:a350': 70, night: 15 } },
  { name: 'Storm outside', mix: { 'aircraft:787': 50, rain: 45, thunder: 55 } },
  { name: 'Deep focus', mix: { brown: 70, 'aircraft:777': 25 } },
  { name: 'By the fire', mix: { fire: 70, rain: 30 } },
  { name: 'Sea and wind', mix: { ocean: 75, wind: 25 } },
  { name: 'Morning in the woods', mix: { forest: 80, wind: 15 } },
];

/** What a flight sounds like: its own cabin, a mix by name, or nothing. */
export const OWN_CABIN = 'cabin';
export const SILENT = 'silent';

export function mixOf(name: string, aircraft: string, own: { name: string; sounds: Mix }[]): Mix {
  if (name === SILENT) return {};
  const saved = own.find((one) => one.name === name)?.sounds ?? PRESETS.find((one) => one.name === name)?.mix;
  return saved ?? { [cabinSound(aircraft)]: 70 };
}
