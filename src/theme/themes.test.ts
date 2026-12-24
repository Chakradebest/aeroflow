import { expect, test } from 'vitest';
import type { Preferences, ThemeName } from '../ipc';
import { BLACK, contrast, mix, parse, type Rgb, WHITE } from './color';
import { PALETTES } from './palettes';
import { THEMES, themeOf, TONE } from './themes';

const usual: Preferences = {
  name: '',
  theme: 'darkGlass',
  accent: '',
  customBackground: '#1b1430',
  customLight: false,
  surface: 'liquid',
  transparency: 60,
  blur: 30,
  refraction: 60,
  glassAngle: 140,
  glassLight: 80,
  glassDepth: 55,
  glassDispersion: 35,
  glassSplay: 25,
  scale: 100,
  motion: 'system',
  motionAmount: 100,
  earthQuality: 'high',
  earthTurns: true,
  earthClouds: true,
  frameRate: 30,
  sidebarOpen: false,
  dailyGoal: 120,
  weeklyGoal: 600,
  quickPlan: { kind: 'countdown', secs: 1500 },
  notifications: true,
  keepInTray: true,
  online: false,
  soundVolume: 60,
  soundFade: 3,
  soundMix: {},
  soundMixes: [],
  flightSound: 'cabin',
  soundPauses: true,
  favoriteRoutes: [],
  favoriteAircraft: [],
  achievements: true,
  renderScale: 100,
  shadows: true,
  smoothEdges: true,
  touchSounds: true,
  momentSounds: true,
  touchVolume: 60,
  playful: true,
  crew: true,
  icon: 'window',
  mapMode: 'satellite',
  daytime: 'live',
  mapColor: 'vivid',
  earthColor: 'natural',
  mapNames: true,
  mapBorders: true,
  mapRoads: false,
};

/** Text on glass at its clearest, over pure white and pure black. */
function check(preferences: Preferences) {
  const theme = themeOf(preferences);
  const { slope, lift } = theme.light ? TONE.light : TONE.dark;
  const tint = parse(theme.tint);
  const over = (behind: Rgb, opacity: number) => mix(behind.map((c) => c * slope + lift) as unknown as Rgb, tint, opacity);
  for (const behind of [BLACK, WHITE]) {
    expect(contrast(parse(theme.text), over(behind, theme.labels))).toBeGreaterThanOrEqual(4.5);
    for (const color of [theme.text, theme.quiet, theme.accent]) expect(contrast(parse(color), over(behind, theme.icons))).toBeGreaterThanOrEqual(3);
  }
  for (const behind of [BLACK, WHITE]) {
    const toned = behind.map((c) => c * slope + lift) as unknown as Rgb;
    const ground = mix(toned, tint, theme.opacity);
    expect(contrast(parse(theme.text), ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(parse(theme.quiet), ground)).toBeGreaterThanOrEqual(4.5);
    // Icons, focus rings and progress.
    expect(contrast(parse(theme.accent), ground)).toBeGreaterThanOrEqual(3);
  }
  expect(contrast(parse(theme.onAccent), parse(theme.accent))).toBeGreaterThanOrEqual(4.5);
  return theme;
}

for (const theme of Object.keys(THEMES) as ThemeName[])
  test(`${theme} can be read at full transparency`, () => {
    const made = check({ ...usual, theme, transparency: 100 });
    // Otherwise it would hardly be glass.
    expect(made.opacity).toBeLessThan(0.75);
  });

for (const theme of Object.keys(PALETTES) as ThemeName[])
  test(`${theme} can be read, light and dark`, () => {
    for (const customLight of [true, false]) {
      const made = check({ ...usual, theme, customLight, transparency: 100 });
      expect(made.opacity).toBeLessThan(0.8);
      expect(made.icons).toBeLessThanOrEqual(made.opacity);
    }
  });

test('any custom color can be read', () => {
  for (const customBackground of ['#000000', '#ffffff', '#ff0000', '#00ff44', '#2233ff', '#808080'])
    for (const customLight of [true, false])
      for (const accent of ['', '#ffff00', '#101010', '#7f7f7f'])
        check({ ...usual, theme: 'custom', customBackground, customLight, accent, transparency: 100 });
});

test('solid surfaces hide what is behind them', () => {
  expect(themeOf({ ...usual, surface: 'solid', transparency: 100 }).opacity).toBe(1);
});
