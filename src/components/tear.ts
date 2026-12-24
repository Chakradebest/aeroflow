/** Tearing a piece of paper off with the pointer: it resists, gives way tooth by tooth, and comes loose. */
import { type PointerEvent, useRef } from 'react';
import { run, still } from '../glass/spring';
import { playRip } from '../sound/touch';

/** Teeth in the perforation, and pixels of pulling that tear all of them. */
const TEETH = 26;
const PULL = 190;
/** How far it opens before it comes off, in degrees. */
const OPENS = 13;

interface Held {
  x: number;
  y: number;
  /** Where the tear begins: the end nearest to the hand. */
  fromTop: boolean;
  loose: { x: number; y: number } | undefined;
  /** For letting it fly on. */
  last: { x: number; y: number; time: number; vx: number; vy: number };
}

export function useTear(done: () => void) {
  const held = useRef<Held | undefined>(undefined);
  /** From 0 to 1. What is torn stays torn. */
  const torn = useRef(0);
  const gone = useRef(false);

  const draw = (piece: HTMLElement, fromTop: boolean, stretch: number, dx: number, dy: number) => {
    const angle = (torn.current * OPENS + stretch * 2) * (fromTop ? 1 : -1);
    piece.style.transformOrigin = fromTop ? '0 100%' : '0 0';
    piece.style.transform = `translate(${dx * 0.02}px, ${dy * 0.02}px) rotate(${angle}deg)`;
    piece.style.setProperty('--torn', String(torn.current));
    piece.dataset.from = fromTop ? 'top' : 'bottom';
  };

  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0 || gone.current) return;
      const piece = event.currentTarget;
      piece.setPointerCapture(event.pointerId);
      const box = piece.getBoundingClientRect();
      const fromTop = torn.current > 0 ? piece.dataset.from === 'top' : event.clientY < box.top + box.height / 2;
      held.current = { x: event.clientX, y: event.clientY, fromTop, loose: undefined, last: { x: event.clientX, y: event.clientY, time: event.timeStamp, vx: 0, vy: 0 } };
      piece.dataset.held = 'true';
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const { current: hand } = held;
      if (!hand) return;
      const piece = event.currentTarget;
      const [dx, dy] = [event.clientX - hand.x, event.clientY - hand.y];
      const { last } = hand;
      const passed = Math.max(1, event.timeStamp - last.time) / 1000;
      hand.last = { x: event.clientX, y: event.clientY, time: event.timeStamp, vx: last.vx * 0.6 + ((event.clientX - last.x) / passed) * 0.4, vy: last.vy * 0.6 + ((event.clientY - last.y) / passed) * 0.4 };
      if (hand.loose) {
        piece.style.transform = `translate(${event.clientX - hand.loose.x}px, ${event.clientY - hand.loose.y}px) rotate(${(hand.fromTop ? 1 : -1) * OPENS + (event.clientX - hand.loose.x) * 0.04}deg)`;
        return;
      }
      // Sideways tears best. Pushing it back into the pass does nothing.
      const pull = Math.max(0, dx + Math.abs(dy) * 0.45);
      const share = Math.min(1, (pull - 14) / PULL);
      const teeth = Math.floor(share * TEETH);
      if (teeth / TEETH > torn.current) {
        torn.current = teeth / TEETH;
        playRip(torn.current);
      }
      draw(piece, hand.fromTop, Math.min(1, pull / PULL), dx, dy);
      if (torn.current < 1) return;
      hand.loose = { x: event.clientX, y: event.clientY };
      piece.dataset.loose = 'true';
      playRip(1.6);
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      const { current: hand } = held;
      held.current = undefined;
      const piece = event.currentTarget;
      piece.dataset.held = 'false';
      if (!hand) return;
      if (!hand.loose) {
        // Not off yet: it falls back as far as the tear lets it.
        const [dx, dy] = [event.clientX - hand.x, event.clientY - hand.y];
        const stretch = Math.min(1, Math.max(0, dx) / PULL);
        run({ from: 1, to: 0, velocity: 0 }, { stiffness: 320, damping: 14 }, (share) => !held.current && draw(piece, hand.fromTop, stretch * share, dx * share, dy * share), 0.01);
        return;
      }
      gone.current = true;
      if (!still()) {
        // Thrown the way it was let go of.
        const { vx, vy } = hand.last;
        const from = piece.style.transform;
        const [x, y] = [event.clientX - hand.loose.x + Math.max(120, vx * 0.35), event.clientY - hand.loose.y + 420 + vy * 0.25];
        piece.animate([{ transform: from, opacity: 1 }, { transform: `translate(${x}px, ${y}px) rotate(${(hand.fromTop ? 1 : -1) * 48}deg)`, opacity: 0 }], { duration: 620, easing: 'cubic-bezier(.35,0,.8,.5)', fill: 'forwards' });
      }
      done();
    },
    onPointerCancel: (event: PointerEvent<HTMLElement>) => {
      const { current: hand } = held;
      held.current = undefined;
      event.currentTarget.dataset.held = 'false';
      if (hand && !hand.loose) draw(event.currentTarget, hand.fromTop, 0, 0, 0);
    },
  };
}
