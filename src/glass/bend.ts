import { type Running, run, still } from './spring';

/** The most a pane is ever bent beyond its usual strength. */
export const MOST_BENT = 1.35;

const running = new WeakMap<Element, Running>();

/**
 * Changes how strongly a pane bends light, as a share of its usual strength, and springs to `to`.
 * Glass arrives and gives way like this, so it always looks like glass.
 */
export function bend(pane: Element | null, from: number, to: number, { stiffness = 320, damping = 22 } = {}): void {
  const maps = pane?.querySelectorAll<SVGElement>(':scope > svg [data-scale]');
  if (!pane || !maps?.length || still()) return;
  running.get(pane)?.stop();
  const apply = (share: number) => {
    for (const map of maps) map.setAttribute('scale', String(Number(map.dataset.scale) * Math.min(share, MOST_BENT)));
  };
  apply(from);
  running.set(pane, run({ from, to, velocity: 0 }, { stiffness, damping }, apply, 0.004));
}
