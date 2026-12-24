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

/** Lightness from 0 to 1, chroma from 0 (gray) to about 0.3, hue in degrees: equal steps look equal. */
export function fromOklch(lightness: number, chroma: number, hue: number): Rgb {
  // Screens can't show every combination. Less color looks right; a clipped channel would shift the hue instead.
  for (let available = chroma; ; available = Math.max(0, available - 0.004)) {
    const linear = toLinear(lightness, available, hue);
    if (available > 0 && !linear.every((channel) => channel >= -0.0005 && channel <= 1.0005)) continue;
    return linear.map((channel) => {
      const value = Math.min(1, Math.max(0, channel));
      return value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
    }) as unknown as Rgb;
  }
}

function toLinear(lightness: number, chroma: number, hue: number): number[] {
  const angle = (hue * Math.PI) / 180;
  const a = chroma * Math.cos(angle);
  const b = chroma * Math.sin(angle);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}
