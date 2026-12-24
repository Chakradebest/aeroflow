import { type ComponentProps, type PointerEvent, useEffect, useLayoutEffect, useRef } from 'react';
import { playTouch } from '../sound/touch';
import { Drop } from './glass';
import { settles, still, type Travel, travelAt } from './spring';

/** Pixels before a press becomes a slide. */
const SLIDES = 6;
/** Stretch per pixel per second, and at most. */
const STRETCH = 0.00016;
const MOST = 0.3;
/** How much larger it is while it moves. */
const LIFT = 0.06;

interface Motion {
  animation: Animation;
  travel: Travel;
  begun: number;
}

interface FlowProps extends ComponentProps<'div'> {
  axis: 'x' | 'y';
  /** Changes whenever another item is selected. */
  selected: string;
}

/**
 * Marks the selected item in a group with a drop of glass. It flows to the next item, stretching with
 * its speed, and magnifies what it passes over. It can also be pressed and slid along the group. Items
 * carry `data-flow`, and the selected one `data-flow="on"`. Adapted from Sorty (MIT, same author).
 */
export function Flow({ axis, selected, className = '', children, ...props }: FlowProps) {
  const group = useRef<HTMLDivElement>(null);
  const drop = useRef<HTMLDivElement>(null);
  const motion = useRef<Motion | undefined>(undefined);
  const place = useRef(0);
  const press = useRef<{ at: number; sliding: boolean } | undefined>(undefined);
  /** The last place and time of a slide, for its speed. */
  const slide = useRef({ time: 0, velocity: 0 });

  const items = () => [...(group.current?.querySelectorAll<HTMLElement>('[data-flow]') ?? [])];
  const chosen = () => items().find((item) => item.dataset.flow === 'on');
  const startOf = (item: HTMLElement) => (axis === 'y' ? item.offsetTop : item.offsetLeft);
  const lengthOf = (item: HTMLElement) => (axis === 'y' ? item.offsetHeight : item.offsetWidth);

  const shape = (at: number, velocity: number, lift: number) => {
    const fast = Math.min(Math.abs(velocity) * STRETCH, MOST);
    const [along, across] = [(1 + fast) * lift, (1 - fast * 0.35) * lift];
    return axis === 'y' ? `translateY(${at}px) scale(${across}, ${along})` : `translateX(${at}px) scale(${along}, ${across})`;
  };
  const lift = (on: boolean) => {
    if (drop.current) drop.current.dataset.lifted = String(on);
  };
  /** Where it is right now, also halfway through a movement. */
  const now = () => {
    const { current: moving } = motion;
    if (!moving) return { place: place.current, velocity: slide.current.velocity };
    return travelAt(moving.travel, (performance.now() - moving.begun) / 1000);
  };
  const stop = () => {
    motion.current?.animation.cancel();
    motion.current = undefined;
  };
  const rest = (at: number) => {
    stop();
    place.current = at;
    slide.current.velocity = 0;
    if (drop.current) drop.current.style.transform = shape(at, 0, 1);
    lift(false);
  };

  /** Worked out as a whole and given to the browser, which plays it smoothly even while a new screen is being built. */
  const travelTo = (droplet: HTMLElement, to: number) => {
    const start = now();
    const travel = { from: start.place, to, velocity: start.velocity };
    const length = settles(travel);
    const steps = Math.ceil(length * 60);
    const wasLifted = droplet.dataset.lifted === 'true';
    // Swinging past the ends would leave the group.
    const all = items();
    const low = all[0] ? startOf(all[0]) : to;
    const last = all.at(-1);
    const high = last ? startOf(last) : to;
    const frames = Array.from({ length: steps + 1 }, (_, index) => {
      const share = index / steps;
      const at = travelAt(travel, share * length);
      const rises = wasLifted ? 1 : Math.min(share * 6, 1);
      const sinks = Math.min((1 - share) * 3, 1);
      return shape(Math.min(Math.max(at.place, low), high), at.velocity, 1 + LIFT * rises * sinks * sinks * (3 - 2 * sinks));
    });
    stop();
    place.current = to;
    slide.current.velocity = 0;
    lift(true);
    droplet.style.transform = shape(to, 0, 1);
    const animation = droplet.animate({ transform: frames }, { duration: length * 1000 });
    const moving = { animation, travel, begun: performance.now() };
    motion.current = moving;
    animation.onfinish = () => {
      if (motion.current !== moving) return;
      motion.current = undefined;
      if (!press.current?.sliding) lift(false);
    };
  };

  /** Where an item is in the group, from the end to the start, so that up is higher. */
  const shareOf = (item: HTMLElement) => {
    const all = items();
    return 1 - all.indexOf(item) / Math.max(all.length - 1, 1);
  };
  const highlight = (item: HTMLElement | undefined) => {
    for (const each of items()) each.dataset.under = String(each === item);
  };

  const flowTo = (item: HTMLElement | undefined) => {
    const { current: droplet } = drop;
    if (!droplet) return;
    const wasVisible = droplet.dataset.visible === 'true';
    droplet.dataset.visible = String(Boolean(item));
    highlight(item);
    if (!item) return stop();
    const [width, height] = [`${item.offsetWidth}px`, `${item.offsetHeight}px`];
    const sideways = `${axis === 'y' ? item.offsetLeft : item.offsetTop}px`;
    const { style } = droplet;
    const [left, top] = axis === 'y' ? [sideways, '0px'] : ['0px', sideways];
    const sameRow = style.left === left && style.top === top;
    const sameSize = axis === 'y' ? style.width === width : style.height === height;
    Object.assign(style, { width, height, left, top });
    const to = startOf(item);
    if (still() || !wasVisible || !sameRow || !sameSize) return rest(to);
    if (Math.abs(to - place.current) < 0.5) {
      // Already there or on its way.
      if (!motion.current && droplet.dataset.lifted === 'true') travelTo(droplet, to);
      return;
    }
    travelTo(droplet, to);
  };
  const latest = useRef({ flowTo, chosen });
  latest.current = { flowTo, chosen };

  // biome-ignore lint/correctness/useExhaustiveDependencies: `selected` says when to look again.
  useLayoutEffect(() => latest.current.flowTo(latest.current.chosen()), [selected]);

  // Items also move when the window, the text size or the group changes. That isn't a movement of the drop.
  useEffect(() => {
    const element = group.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      if (press.current || motion.current || !drop.current) return;
      drop.current.dataset.visible = 'false';
      latest.current.flowTo(latest.current.chosen());
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const pointAt = (event: PointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    return axis === 'y' ? event.clientY - box.top : event.clientX - box.left;
  };
  const nearest = (at: number) => {
    const distance = (item: HTMLElement) => Math.abs(startOf(item) + lengthOf(item) / 2 - at);
    return items().sort((a, b) => distance(a) - distance(b))[0];
  };
  const release = (event: PointerEvent, cancelled: boolean) => {
    const { current: held } = press;
    press.current = undefined;
    if (!held) return;
    if (!held.sliding) {
      // The click that follows selects the item. Without one, the drop goes back.
      if (cancelled) flowTo(chosen());
      else setTimeout(() => !press.current && latest.current.flowTo(latest.current.chosen()), 60);
      return;
    }
    const item = cancelled ? undefined : nearest(pointAt(event));
    if (item && item !== chosen()) {
      playTouch('select', shareOf(item));
      flowTo(item);
      item.click();
    } else flowTo(chosen());
  };

  return (
    <div
      ref={group}
      className={`flow ${className}`}
      onPointerDown={(event) => {
        const item = (event.target as Element).closest<HTMLElement>('[data-flow]');
        if (event.button !== 0 || !item) return;
        press.current = { at: axis === 'y' ? event.clientY : event.clientX, sliding: false };
        playTouch(axis === 'y' ? 'flow' : 'select', shareOf(item));
        flowTo(item);
      }}
      onPointerMove={(event) => {
        const { current: held } = press;
        const { current: droplet } = drop;
        if (!held || !droplet) return;
        if (!held.sliding) {
          if (Math.abs((axis === 'y' ? event.clientY : event.clientX) - held.at) < SLIDES) return;
          held.sliding = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          lift(true);
        }
        const at = pointAt(event);
        const all = items();
        const item = nearest(at);
        const [first, last] = [all[0], all.at(-1)];
        if (!item || !first || !last) return;
        if (item.dataset.under !== 'true') playTouch('pass', shareOf(item));
        highlight(item);
        droplet.style.width = `${item.offsetWidth}px`;
        const goal = Math.min(Math.max(at - lengthOf(item) / 2, startOf(first)), startOf(last) + lengthOf(last) - lengthOf(item));
        // Catches up within a few events, so taking hold of it isn't a jump.
        const { place: from } = now();
        stop();
        const to = from + (goal - from) * 0.55;
        const passed = Math.max(event.timeStamp - slide.current.time, 1);
        const velocity = slide.current.velocity * 0.7 + (((to - from) / passed) * 1000) * 0.3;
        slide.current = { time: event.timeStamp, velocity };
        place.current = to;
        droplet.style.transform = shape(to, velocity, 1 + LIFT);
      }}
      onPointerUp={(event) => release(event, false)}
      onPointerCancel={(event) => release(event, true)}
      {...props}
    >
      <Drop ref={drop} className="flow-drop" data-visible="false" data-lifted="false" />
      {children}
    </div>
  );
}
