/** Springs, worked out rather than simulated, so a slow frame never changes where they go. */
export interface Travel {
  from: number;
  to: number;
  /** At the start, per second. */
  velocity: number;
}
export interface Spring {
  stiffness: number;
  damping: number;
  mass?: number;
}

/** Of what marks the selected item. */
const USUAL: Spring = { stiffness: 260, damping: 25 };

const parts = ({ stiffness, damping, mass = 1 }: Spring) => {
  const slows = damping / (2 * mass);
  return { slows, swings: Math.sqrt(Math.max(stiffness / mass - slows ** 2, 1)) };
};

/** Place and velocity after some seconds. */
export function travelAt({ from, to, velocity }: Travel, seconds: number, spring = USUAL) {
  const { slows, swings } = parts(spring);
  const away = from - to;
  const turn = (velocity + slows * away) / swings;
  const fades = Math.exp(-slows * seconds);
  const [cos, sin] = [Math.cos(swings * seconds), Math.sin(swings * seconds)];
  const place = fades * (away * cos + turn * sin);
  return { place: to + place, velocity: fades * swings * (turn * cos - away * sin) - slows * place };
}

/** Seconds until it can no longer be seen moving. `fine` is the smallest step that shows. */
export function settles({ from, to, velocity }: Travel, spring = USUAL, fine = 0.25): number {
  const { slows, swings } = parts(spring);
  const reach = Math.abs(from - to) + Math.abs(velocity) / swings;
  return Math.min(Math.max(Math.log(Math.max(reach / fine, 1)) / slows, 0.18), 1.2);
}

export interface Running {
  stop: () => void;
  now: () => { place: number; velocity: number };
}

/** Runs a spring, one step per frame. */
export function run(travel: Travel, spring: Spring, step: (place: number) => void, fine?: number, done?: () => void): Running {
  const begun = performance.now();
  const length = settles(travel, spring, fine);
  const now = () => travelAt(travel, (performance.now() - begun) / 1000, spring);
  let frame = requestAnimationFrame(function draw() {
    if ((performance.now() - begun) / 1000 >= length) {
      step(travel.to);
      done?.();
      return;
    }
    step(now().place);
    frame = requestAnimationFrame(draw);
  });
  return { stop: () => cancelAnimationFrame(frame), now };
}

/** Whether the user wants things to keep still. theme/themes.ts decides. */
export const still = () => document.documentElement.dataset.still === 'true';
