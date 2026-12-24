import { type PointerEvent, type ReactNode, useEffect, useRef } from 'react';
import { playTouch } from '../sound/touch';
import { bend, MOST_BENT } from './bend';
import { Glass } from './glass';
import { type Running, run, still } from './spring';

/** The edge in front hurries and the one behind follows, which stretches the droplet. */
const FRONT = { stiffness: 620, damping: 34 };
const BACK = { stiffness: 300, damping: 26 };
/** Pixels before a press becomes a slide, and how far off the bar a slide cancels. */
const SLIDES = 8;
const LETS_GO = 64;

/** One side of the droplet. */
class Edge {
  private at = 0;
  private running: Running | undefined;
  constructor(private readonly show: () => void) {}
  get place() {
    return this.at;
  }
  jump(to: number) {
    this.running?.stop();
    this.running = undefined;
    this.at = to;
    this.show();
  }
  flow(to: number, spring: typeof FRONT) {
    const velocity = this.running?.now().velocity ?? 0;
    this.running?.stop();
    this.running = run({ from: this.at, to, velocity }, spring, (place) => {
      this.at = place;
      this.show();
      if (place === to) this.running = undefined;
    });
  }
}

/**
 * A floating bar of glass. A droplet of thicker glass lies under the button in use. It flows after the
 * pointer, and can be pressed and slid along the bar: letting go over a button presses it.
 * Adapted from Sorty (MIT, same author).
 */
export function Toolbar({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);
  const drop = useRef<HTMLSpanElement>(null);
  const edges = useRef<{ left: Edge; right: Edge } | undefined>(undefined);
  edges.current ??= (() => {
    const show = () => {
      if (!drop.current || !edges.current) return;
      const { left, right } = edges.current;
      drop.current.style.left = `${left.place}px`;
      drop.current.style.width = `${Math.max(right.place - left.place, 0)}px`;
    };
    return { left: new Edge(show), right: new Edge(show) };
  })();
  const { left, right } = edges.current;
  const press = useRef<{ x: number; sliding: boolean } | undefined>(undefined);
  const hovering = useRef(false);

  /** Something can open out of the bar, with buttons of its own. */
  const isMine = (element: Element) => element.closest('.glass') === bar.current;
  const buttons = () => [...(bar.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])].filter((button) => isMine(button) && button.offsetWidth > 0);
  const startOf = (button: HTMLElement) => {
    let at = 0;
    for (let each: HTMLElement | null = button; each && each !== bar.current; each = each.offsetParent as HTMLElement | null) at += each.offsetLeft;
    return at;
  };
  const resting = () => buttons().find((button) => button.ariaPressed === 'true');
  const flowTo = (button: HTMLElement | undefined) => {
    const { current: droplet } = drop;
    if (!droplet) return;
    const wasVisible = droplet.dataset.visible === 'true';
    droplet.dataset.visible = String(Boolean(button));
    for (const each of buttons()) each.dataset.under = String(each === button);
    if (!button) return;
    const from = startOf(button);
    const to = from + button.offsetWidth;
    // It appears in place and only flows from one button to the next.
    if (still() || !wasVisible) {
      left.jump(from);
      right.jump(to);
    } else if (Math.abs(from - left.place) > 0.5 || Math.abs(to - right.place) > 0.5) {
      const goesRight = from > left.place;
      left.flow(from, goesRight ? BACK : FRONT);
      right.flow(to, goesRight ? FRONT : BACK);
    }
  };
  // Another button may be the one in use now.
  useEffect(() => {
    if (!hovering.current && !press.current) flowTo(resting());
  });

  const setState = (name: 'pressed' | 'sliding', on: boolean) => {
    if (bar.current) bar.current.dataset[name] = String(on);
  };
  const nearest = (x: number) => {
    const distance = (button: HTMLElement) => Math.abs(startOf(button) + button.offsetWidth / 2 - x);
    return buttons().sort((a, b) => distance(a) - distance(b))[0];
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const pane = event.currentTarget;
    const box = pane.getBoundingClientRect();
    const x = event.clientX - box.left;
    pane.style.setProperty('--at-x', `${x}px`);
    pane.style.setProperty('--at-y', `${event.clientY - box.top}px`);
    // The light on the rim turns toward the pointer.
    pane.style.setProperty('--light', `${((x / box.width) * 2 - 1) * 60}deg`);
    const { current: held } = press;
    if (!held) return;
    if (!held.sliding) {
      if (Math.abs(event.clientX - held.x) < SLIDES) return;
      held.sliding = true;
      // The bar gets the rest of this press, so no button is clicked by accident.
      pane.setPointerCapture(event.pointerId);
      setState('sliding', true);
      // Otherwise the button it started on keeps the focus, and Space would press it.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    }
    const under = nearest(x);
    if (!under || !drop.current) return;
    if (under.dataset.under !== 'true') playTouch('pass', x / box.width);
    for (const each of buttons()) each.dataset.under = String(each === under);
    drop.current.dataset.visible = 'true';
    const half = under.offsetWidth / 2;
    const middle = Math.min(Math.max(x, half), pane.clientWidth - half);
    if (still()) {
      left.jump(middle - half);
      right.jump(middle + half);
    } else {
      left.flow(middle - half, FRONT);
      right.flow(middle + half, FRONT);
    }
  };

  const release = (event: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const { current: held } = press;
    press.current = undefined;
    setState('pressed', false);
    if (!held) return;
    bend(bar.current, MOST_BENT, 1, { stiffness: 380, damping: 13 });
    if (!held.sliding) return;
    setState('sliding', false);
    const box = event.currentTarget.getBoundingClientRect();
    const away = event.clientY < box.top - LETS_GO || event.clientY > box.bottom + LETS_GO;
    const button = cancelled || away ? undefined : nearest(event.clientX - box.left);
    flowTo(button ?? resting());
    button?.click();
  };

  return (
    <Glass
      ref={bar}
      holds="labels"
      role="toolbar"
      aria-label={label}
      className={`toolbar ${className}`}
      onPointerMove={onPointerMove}
      onPointerOver={({ target }) => {
        hovering.current = true;
        if (press.current?.sliding) return;
        const button = (target as Element).closest<HTMLElement>('button:not(:disabled)');
        flowTo(button && isMine(button) ? button : resting());
      }}
      onPointerDown={(event) => {
        const button = (event.target as Element).closest('button:not(:disabled)');
        if (event.button !== 0 || !button || !isMine(button)) return;
        press.current = { x: event.clientX, sliding: false };
        setState('pressed', true);
        const box = event.currentTarget.getBoundingClientRect();
        playTouch('select', (event.clientX - box.left) / box.width);
        bend(bar.current, 1, MOST_BENT);
      }}
      onPointerUp={(event) => release(event, false)}
      onPointerCancel={(event) => release(event, true)}
      onPointerLeave={(event) => {
        hovering.current = false;
        if (press.current?.sliding) return;
        if (press.current) release(event, true);
        flowTo(resting());
      }}
    >
      <span aria-hidden="true" className="inner-light" />
      <span ref={drop} aria-hidden="true" data-visible="false" className="droplet" />
      {children}
    </Glass>
  );
}
