/**
 * Makes everything that can be pressed behave like a drop of glass: it swells, lights up from the
 * pointer, stretches after it, and springs back. One set of listeners serves every control.
 * Adapted from Sorty (MIT, same author).
 */
import { playTouch } from '../sound/touch';
import { run, still } from './spring';

/** Bars give way as a whole, so their own buttons don't. */
const SOFT = '.button, .icon-button, .nav-toggle, .theme-sky, .icon-choice > img';
const inBar = (element: Element) => element.closest('.glass, .toolbar')?.matches('.toolbar') ?? false;

/** How far a control follows the pointer that holds it, and the most it stretches. */
const FOLLOWS = 0.14;
const FARTHEST = 9;
const STRETCH = 0.012;

/** Gives way less and less, like something elastic. */
const soften = (distance: number) => Math.sign(distance) * FARTHEST * (1 - Math.exp((-Math.abs(distance) * FOLLOWS) / FARTHEST));

interface Held {
  element: HTMLElement;
  x: number;
  y: number;
  pullX: number;
  pullY: number;
}

export function startTouch(): void {
  let held: Held | undefined;
  const plain = () => document.documentElement.dataset.surface === 'solid' || still();

  const light = (element: HTMLElement, event: PointerEvent) => {
    const box = element.getBoundingClientRect();
    element.style.setProperty('--at-x', `${event.clientX - box.left}px`);
    element.style.setProperty('--at-y', `${event.clientY - box.top}px`);
  };
  const letGo = () => {
    if (!held) return;
    const { element, pullX, pullY } = held;
    held = undefined;
    element.dataset.held = 'false';
    run(
      { from: 1, to: 0, velocity: 0 },
      { stiffness: 420, damping: 13, mass: 0.7 },
      // Pressed again meanwhile: the new press decides.
      (share) => element.dataset.held !== 'true' && pull(element, pullX * share, pullY * share, share),
      0.01,
      () => element.dataset.held !== 'true' && element.style.removeProperty('transform'),
    );
  };

  addEventListener(
    'pointerdown',
    (event: PointerEvent) => {
      if (event.button !== 0) return;
      const element = (event.target as Element | null)?.closest<HTMLElement>(SOFT);
      if (!element || element.matches(':disabled') || inBar(element)) return;
      playTouch('press', 1 - event.clientY / innerHeight);
      if (plain()) return;
      const mine: Held = { element, x: event.clientX, y: event.clientY, pullX: 0, pullY: 0 };
      held = mine;
      element.dataset.held = 'true';
      light(element, event);
      run({ from: 0, to: 1, velocity: 0 }, { stiffness: 700, damping: 26 }, (share) => held === mine && pull(element, mine.pullX, mine.pullY, share), 0.01);
    },
    { capture: true, passive: true },
  );
  addEventListener(
    'pointermove',
    (event: PointerEvent) => {
      if (!held) return;
      light(held.element, event);
      held.pullX = soften(event.clientX - held.x);
      held.pullY = soften(event.clientY - held.y);
      pull(held.element, held.pullX, held.pullY, 1);
    },
    { capture: true, passive: true },
  );
  for (const type of ['pointerup', 'pointercancel', 'blur'] as const) addEventListener(type, letGo, { capture: true, passive: true });
}

/** Moves a control a little and stretches it in that direction. */
function pull(element: HTMLElement, x: number, y: number, pressed: number): void {
  // Small things swell more, so that all seem equally soft.
  const swell = 1 + pressed * Math.min(0.09, 5 / Math.max(element.offsetWidth, 40));
  const wide = swell + (Math.abs(x) - Math.abs(y)) * STRETCH;
  const tall = swell + (Math.abs(y) - Math.abs(x)) * STRETCH;
  element.style.transform = `translate(${x}px, ${y}px) scale(${wide}, ${tall})`;
}
