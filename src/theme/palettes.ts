/**
 * Color themes from Sorty (MIT, same author), carried over to AeroFlow's sky and glass. A group sets how
 * things are shaped and how large the text is; a palette sets the color, for a light and a dark version.
 */
import { format, fromOklch } from './color';

type HueAndChroma = readonly [hue: number, chroma: number];
type Lch = readonly [lightness: number, chroma: number, hue: number];

/** Everything about a theme that isn't color. */
export interface Look {
  /** Corners and sizes, compared with the usual ones. */
  corners: number;
  size: number;
  /** Quiet text nearly as strong as the rest, for eyes that need it. */
  strong: boolean;
  /** Font of titles. */
  titles: string;
}
export const USUAL_LOOK: Look = { corners: 1, size: 1, strong: false, titles: '' };

export interface Palette {
  label: string;
  /** Tint of the grays. */
  gray: HueAndChroma;
  accent: HueAndChroma;
  /** For accents that only look like themselves darker or lighter than usual. */
  accentLightness?: readonly [light: number, dark: number];
  /** Color of the sky and the glass, where the theme has one of its own. */
  frame?: { light: Lch; dark: Lch };
  /** Dark surfaces are this much darker than usual. */
  deeper?: number;
  /** Has no light version. */
  alwaysDark?: boolean;
  look?: Partial<Look>;
}

const everyday = {
  fjord: { label: 'Fjord', gray: [235, 0.014], accent: [232, 0.105] },
  graphite: { label: 'Graphite', gray: [265, 0.006], accent: [262, 0.17] },
  clearDay: { label: 'Clear Day', gray: [240, 0.004], accent: [250, 0.15] },
  dots: { label: 'Dot Matrix', gray: [0, 0], accent: [27, 0.2], frame: { light: [0.93, 0, 0], dark: [0.145, 0, 0] }, deeper: 0.06, look: { titles: 'Bahnschrift' } },
  // True black, which screens with pixels of their own light turn off entirely.
  blackout: { label: 'Blackout', gray: [260, 0.004], accent: [235, 0.1], deeper: 0.215, alwaysDark: true },
} satisfies Record<string, Palette>;
const kids = {
  duckPond: { label: 'Duck Pond', gray: [235, 0.014], accent: [240, 0.14], frame: { light: [0.935, 0.095, 98], dark: [0.24, 0.04, 235] } },
  treehouse: { label: 'Treehouse', gray: [145, 0.014], accent: [148, 0.13], frame: { light: [0.915, 0.07, 138], dark: [0.23, 0.035, 150] } },
  spaceCamp: { label: 'Space Camp', gray: [268, 0.02], accent: [42, 0.15], frame: { light: [0.9, 0.05, 292], dark: [0.2, 0.065, 275] } },
  gummyBear: { label: 'Gummy Bear', gray: [15, 0.012], accent: [18, 0.19], frame: { light: [0.91, 0.055, 20], dark: [0.23, 0.045, 12] } },
} satisfies Record<string, Palette>;
const teens = {
  mixtape: { label: 'Mixtape', gray: [300, 0.014], accent: [305, 0.17], frame: { light: [0.905, 0.12, 85], dark: [0.23, 0.05, 305] } },
  sticker: { label: 'Sticker Sheet', gray: [350, 0.01], accent: [355, 0.2], frame: { light: [0.93, 0.13, 118], dark: [0.22, 0.045, 352] } },
  chrome: { label: 'Liquid Chrome', gray: [265, 0.01], accent: [265, 0.03], accentLightness: [0.34, 0.9], frame: { light: [0.895, 0.012, 265], dark: [0.14, 0.008, 265] }, deeper: 0.055 },
  arcade: { label: 'Arcade', gray: [285, 0.022], accent: [178, 0.14], accentLightness: [0.47, 0.86], frame: { light: [0.905, 0.05, 178], dark: [0.17, 0.06, 285] }, deeper: 0.04 },
} satisfies Record<string, Palette>;
const twenties = {
  vinyl: { label: 'Vinyl', gray: [205, 0.012], accent: [33, 0.17], frame: { light: [0.905, 0.035, 205], dark: [0.225, 0.03, 210] } },
  matcha: { label: 'Matcha', gray: [120, 0.012], accent: [128, 0.1], frame: { light: [0.915, 0.05, 118], dark: [0.225, 0.025, 125] } },
  fig: { label: 'Fig', gray: [335, 0.014], accent: [345, 0.13], accentLightness: [0.44, 0.79], frame: { light: [0.915, 0.024, 335], dark: [0.22, 0.035, 330] } },
  denim: { label: 'Denim', gray: [255, 0.014], accent: [50, 0.12], accentLightness: [0.48, 0.79], frame: { light: [0.895, 0.045, 255], dark: [0.23, 0.05, 260] } },
} satisfies Record<string, Palette>;
const work = {
  titanium: { label: 'Titanium', gray: [75, 0.005], accent: [75, 0.012], accentLightness: [0.36, 0.86], frame: { light: [0.9, 0.006, 75], dark: [0.2, 0.004, 75] } },
  ledger: { label: 'Ledger', gray: [160, 0.008], accent: [158, 0.09], frame: { light: [0.925, 0.028, 155], dark: [0.205, 0.022, 160] } },
  indexTab: { label: 'Index Tab', gray: [255, 0.012], accent: [25, 0.17], frame: { light: [0.915, 0.02, 255], dark: [0.205, 0.025, 258] } },
  // Amber rather than blue, which is easier on the eyes late in the evening.
  nightShift: { label: 'Night Shift', gray: [65, 0.01], accent: [72, 0.12], frame: { light: [0.92, 0.025, 75], dark: [0.145, 0.012, 65] }, deeper: 0.055 },
} satisfies Record<string, Palette>;
const timeless = {
  library: { label: 'Library', gray: [20, 0.01], accent: [18, 0.14], accentLightness: [0.38, 0.82], frame: { light: [0.935, 0.014, 35], dark: [0.2, 0.03, 18] } },
  fountainPen: { label: 'Fountain Pen', gray: [165, 0.012], accent: [162, 0.075], accentLightness: [0.38, 0.82], frame: { light: [0.945, 0.028, 162], dark: [0.2, 0.025, 165] } },
  harbor: { label: 'Harbor', gray: [250, 0.014], accent: [252, 0.1], accentLightness: [0.38, 0.83], frame: { light: [0.94, 0.026, 250], dark: [0.2, 0.035, 252] } },
  largePrint: { label: 'Large Print', gray: [0, 0], accent: [255, 0.16], accentLightness: [0.38, 0.83], frame: { light: [0.97, 0, 0], dark: [0.12, 0, 0] }, deeper: 0.07, look: { size: 1.2, titles: '' } },
} satisfies Record<string, Palette>;

export type PaletteName = keyof (typeof everyday & typeof kids & typeof teens & typeof twenties & typeof work & typeof timeless);

export const GROUPS: { name: string; about: string; look: Look; palettes: Partial<Record<PaletteName, Palette>> }[] = [
  { name: 'Everyday', about: 'Quiet, for anyone', look: USUAL_LOOK, palettes: everyday },
  { name: 'Kids', about: 'Bright, round and a little larger', look: { ...USUAL_LOOK, corners: 1.4, size: 1.0625 }, palettes: kids },
  { name: 'Teens', about: 'Loud color, rounder', look: { ...USUAL_LOOK, corners: 1.2 }, palettes: teens },
  { name: 'Twenties', about: 'Warmer, with some character', look: USUAL_LOOK, palettes: twenties },
  { name: 'Work', about: 'Neutral, with tighter corners', look: { ...USUAL_LOOK, corners: 0.7 }, palettes: work },
  { name: 'Timeless', about: 'Larger text and stronger contrast', look: { corners: 1, size: 1.1, strong: true, titles: 'Sitka Heading' }, palettes: timeless },
];

export const PALETTES = Object.assign({}, ...GROUPS.map(({ palettes }) => palettes)) as Record<PaletteName, Palette>;
export const isPalette = (name: string): name is PaletteName => Object.hasOwn(PALETTES, name);

export function lookOf(name: PaletteName): Look {
  const palette = PALETTES[name];
  return { ...(GROUPS.find(({ palettes }) => name in palettes)?.look ?? USUAL_LOOK), ...palette.look };
}

/** What the theme engine asks of a theme, worked out for a light or a dark sky. */
export function paint(name: PaletteName, wantsLight: boolean) {
  const palette = PALETTES[name];
  const { gray, accent, accentLightness, frame, deeper = 0, alwaysDark = false } = palette;
  const light = wantsLight && !alwaysDark;
  const { strong } = lookOf(name);
  const [grayHue, grayChroma] = gray;
  const [hue, chroma] = accent;
  const own = frame?.[light ? 'light' : 'dark'] ?? ([light ? 0.92 : 0.2 - deeper / 2, grayChroma, grayHue] as const);
  const color = (lightness: number, amount: number, at: number) => format(fromOklch(lightness, amount, at));
  return {
    label: palette.label,
    light,
    // Behind the Earth a dark sky is far darker than a window's frame.
    canvas: light ? color(own[0], own[1], own[2]) : alwaysDark ? '#000000' : color(Math.max(own[0] - 0.09, 0.05), own[1] * 0.8, own[2]),
    tint: light ? color(0.985, Math.min(own[1] * 0.2, 0.014), own[2]) : color(own[0], own[1], own[2]),
    text: light ? color(strong ? 0.16 : 0.22, grayChroma, grayHue) : color(strong ? 0.985 : 0.965, grayChroma * 0.6, grayHue),
    quiet: light ? color(strong ? 0.34 : 0.43, grayChroma * 1.4, grayHue) : color(strong ? 0.9 : 0.82, grayChroma * 1.4, grayHue),
    accent: color(accentLightness?.[light ? 0 : 1] ?? (light ? 0.5 : 0.78), chroma, hue),
    air: color(light ? 0.8 : 0.72, Math.min(Math.max(chroma, 0.04), 0.13), hue),
  };
}
