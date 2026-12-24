/**
 * Where a camera stands, what it looks at, and through which lens. Real pictures of aircraft are taken from far
 * away with long lenses. Close up with a wide one, any aircraft looks like a toy.
 */
export type Triple = [number, number, number];

export interface Shot {
  /** In lengths of the aircraft from its middle: forward, to the lit side, up. */
  at: Triple;
  to: Triple;
  /** Angle of view across the picture, in degrees. A 200 mm lens has 10, a 50 mm one 40, a 24 mm one 74. */
  lens: number;
  /** How far the camera travels in ten seconds, in the same measure. */
  drift?: Triple;
  /** The nearest engine is what counts, not the whole aircraft. */
  engine?: boolean;
}

export const SHOTS = {
  follow: { at: [-2.5, 0.95, 0.42], to: [0.12, 0, 0.0], lens: 29 },
  rear: { at: [-2.2, 1.75, 0.3], to: [0.02, 0, 0.02], lens: 24 },
  front: { at: [2.5, 1.75, 0.16], to: [-0.02, 0, 0.0], lens: 22 },
  side: { at: [0.12, 4.2, 0.22], to: [0, 0, 0.01], lens: 17 },
  engine: { at: [0.42, 0.34, 0.05], to: [0, 0, 0], lens: 34, engine: true },
  wing: { at: [-0.3, 0.115, 0.12], to: [0.06, 0.42, 0.0], lens: 50 },
  above: { at: [-0.9, 0.8, 2.6], to: [0.02, 0.02, 0], lens: 25 },
  below: { at: [1.35, 1.0, -0.95], to: [0, 0, 0], lens: 38 },
  wide: { at: [-3.6, 5.2, 1.5], to: [0.9, 0.5, -0.25], lens: 40 },
  orbit: { at: [1.9, 1.9, 0.45], to: [0, 0, 0], lens: 26 },
} satisfies Record<string, Shot>;
export type Still = keyof typeof SHOTS;

/** Seconds between two cuts. */
export const CUT = 13;

/** What the film cuts between. It begins with those that need little land, while the rest arrives. Each shot moves a little, as if from another aircraft flying along. */
export const FILM: Shot[] = [
  { at: [2.9, 1.5, 0.12], to: [0.02, 0, 0], lens: 20, drift: [-0.35, 0.05, 0.03] },
  { at: [0.5, 0.36, 0.045], to: [0, 0, 0], lens: 32, engine: true, drift: [-0.05, 0.01, 0.01] },
  { at: [1.55, 0.85, -0.55], to: [0, 0, 0], lens: 34, drift: [-0.25, 0.1, 0.05] },
  { at: [-2.6, 1.3, 0.5], to: [0.1, 0, 0], lens: 25, drift: [0.4, 0, -0.06] },
  { at: [0.35, 4.4, 0.05], to: [0, 0, 0.01], lens: 16, drift: [-0.45, 0, 0.05] },
  { at: [-2.2, 2.6, 0.14], to: [0, 0, 0.02], lens: 21, drift: [0.35, 0, 0.05] },
  { at: [-4.2, 5.8, 1.35], to: [0.9, 0.4, -0.3], lens: 38, drift: [0.5, -0.1, 0] },
  { at: [-0.34, 0.12, 0.13], to: [0.06, 0.42, 0.0], lens: 52, drift: [0.02, 0, 0.005] },
  { at: [-1.1, 0.9, 2.3], to: [0.02, 0.02, 0], lens: 26, drift: [0.3, 0.05, 0] },
];
