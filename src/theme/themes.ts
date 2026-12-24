import type { Preferences, ThemeName } from '../ipc';
import { BLACK, contrast, format, mix, parse, type Rgb, readable, WHITE } from './color';

interface ThemeSource {
  label: string;
  light: boolean;
  /** The sky behind everything. */
  canvas: string;
  /** What glass is tinted with. Solid surfaces use it as it is. */
  tint: string;
  text: string;
  quiet: string;
  accent: string;
  /** The air around the Earth. */
  air: string;
}

export const THEMES: Record<Exclude<ThemeName, 'custom'>, ThemeSource> = {
  darkGlass: {
    label: 'Dark Glass',
    light: false,
    canvas: '#090b10',
    tint: '#15181f',
    text: '#f4f6f9',
    quiet: '#bac1cc',
    accent: '#8fbcff',
    air: '#6ea8ff',
  },
  lightGlass: {
    label: 'Light Glass',
    light: true,
    canvas: '#d9e2ee',
    tint: '#ffffff',
    text: '#13171e',
    quiet: '#454e5d',
    accent: '#1c5cc8',
    air: '#8dbdff',
  },
  midnightAviation: {
    label: 'Midnight Aviation',
    light: false,
    canvas: '#040919',
    tint: '#0c1738',
    text: '#eef3ff',
    quiet: '#b0bde2',
    accent: '#ffc56e',
    air: '#4d7cff',
  },
  deepOcean: {
    label: 'Deep Ocean',
    light: false,
    canvas: '#021217',
    tint: '#08272f',
    text: '#e8f7f7',
    quiet: '#a6c8cc',
    accent: '#62e2d0',
    air: '#36c4d8',
  },
  arctic: {
    label: 'Arctic',
    light: true,
    canvas: '#cfe3ec',
    tint: '#f4fbfe',
    text: '#0d2430',
    quiet: '#385160',
    accent: '#006384',
    air: '#a4e2ff',
  },
  sunset: {
    label: 'Sunset',
    light: false,
    canvas: '#190b1a',
    tint: '#2d1729',
    text: '#fff2eb',
    quiet: '#dfbcbb',
    accent: '#ff9f70',
    air: '#ff8c5f',
  },
};

/**
 * Glass evens out whatever is behind it before it is tinted: dark glass dims it, light
 * glass washes it out. Each channel becomes `slope * value + lift`. glass.tsx puts the same
 * numbers in its filter, so the contrast worked out below holds on screen.
 */
export const TONE = {
  dark: { slope: 0.6, lift: 0 },
  light: { slope: 0.5, lift: 0.5 },
} as const;

/** Least opacity at which every text color can be read, whatever is behind the glass. */
export function leastTint(theme: { light: boolean; tint: Rgb; texts: Rgb[] }): number {
  const { slope, lift } = theme.light ? TONE.light : TONE.dark;
  const worst = (theme.light ? BLACK : WHITE).map((c) => c * slope + lift) as unknown as Rgb;
  for (let share = 0.3; share < 1; share += 0.01) {
    const ground = mix(worst, theme.tint, share);
    if (theme.texts.every((text) => contrast(text, ground) >= 4.5)) return share;
  }
  return 1;
}

export interface Theme {
  light: boolean;
  canvas: string;
  tint: string;
  text: string;
  quiet: string;
  accent: string;
  onAccent: string;
  air: string;
  /** Opacity of the tint. */
  opacity: number;
}

function source(preferences: Preferences): ThemeSource {
  if (preferences.theme !== 'custom') return THEMES[preferences.theme];
  const light = preferences.customLight;
  const base = parse(preferences.customBackground);
  // The background gives the hue; light and dark still have to look like it.
  const canvas = light ? mix(base, WHITE, 0.72) : mix(base, BLACK, 0.45);
  const tint = light ? mix(base, WHITE, 0.94) : mix(base, BLACK, 0.55);
  const ink = light ? BLACK : WHITE;
  return {
    label: 'Custom',
    light,
    canvas: format(canvas),
    tint: format(tint),
    text: format(mix(base, ink, 0.93)),
    quiet: format(readable(mix(tint, ink, 0.6), tint, 7)),
    accent: format(mix(base, ink, 0.45)),
    air: format(mix(base, WHITE, 0.5)),
  };
}

export function themeOf(preferences: Preferences): Theme {
  const from = source(preferences);
  const tint = parse(from.tint);
  const accent = readable(parse(preferences.accent || from.accent), tint, 5.5);
  const least = leastTint({
    light: from.light,
    tint,
    texts: [parse(from.text), parse(from.quiet)],
  });
  const share = preferences.transparency / 100;
  const opacity =
    preferences.surface === 'solid' ? 1 : Math.max(0.97 + (least - 0.97) * share, least);
  return {
    light: from.light,
    canvas: from.canvas,
    tint: from.tint,
    text: from.text,
    quiet: from.quiet,
    accent: format(accent),
    onAccent: format(contrast(BLACK, accent) > contrast(WHITE, accent) ? BLACK : WHITE),
    air: from.air,
    opacity,
  };
}

/** Whether things should move, and how much of their usual time that takes. */
export function motionOf(preferences: Preferences, systemReduces: boolean): number {
  const reduce =
    preferences.motion === 'reduced' || (preferences.motion === 'system' && systemReduces);
  return reduce ? 0 : preferences.motionAmount / 100;
}

export function applyTheme(preferences: Preferences, systemReduces: boolean): Theme {
  const theme = themeOf(preferences);
  const root = document.documentElement;
  const set = (name: string, value: string | number) =>
    root.style.setProperty(`--${name}`, String(value));
  for (const name of ['canvas', 'tint', 'text', 'quiet', 'accent', 'air'] as const)
    set(name, theme[name]);
  set('on-accent', theme.onAccent);
  set('tint-share', `${(theme.opacity * 100).toFixed(1)}%`);
  set('frost', `${((preferences.blur / 100) * 26).toFixed(1)}px`);
  set('motion', motionOf(preferences, systemReduces));
  root.dataset.scheme = theme.light ? 'light' : 'dark';
  root.dataset.surface =
    preferences.surface === 'liquid' && root.dataset.engine === 'webkit' ? 'frosted' : preferences.surface;
  root.dataset.still = String(motionOf(preferences, systemReduces) === 0);
  root.style.fontSize = `${preferences.scale}%`;
  return theme;
}
