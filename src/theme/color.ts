/** Color arithmetic for the theme engine. Channels run from 0 to 1. */
export type Rgb = readonly [number, number, number];

export const BLACK: Rgb = [0, 0, 0];
export const WHITE: Rgb = [1, 1, 1];

export function parse(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

export const format = (color: Rgb): string =>
  `#${color.map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('')}`;

/** `share` of `over`, the rest `under`: what a see-through layer looks like. */
export const mix = (under: Rgb, over: Rgb, share: number): Rgb => [
  under[0] + (over[0] - under[0]) * share,
  under[1] + (over[1] - under[1]) * share,
  under[2] + (over[2] - under[2]) * share,
];

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [
    number,
    number,
    number,
  ];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast, from 1 to 21. */
export function contrast(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** `color`, moved toward black or white just far enough to be read on `on`. */
export function readable(color: Rgb, on: Rgb, ratio: number): Rgb {
  const toward = contrast(WHITE, on) > contrast(BLACK, on) ? WHITE : BLACK;
  for (let share = 0; share < 1; share += 0.04) {
    const candidate = mix(color, toward, share);
    if (contrast(candidate, on) >= ratio) return candidate;
  }
  return toward;
}
