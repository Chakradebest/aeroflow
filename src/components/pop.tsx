import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Glass } from '../glass/glass';
import { playTouch } from '../sound/touch';

/** A round button in a bar, and the pane of glass that wells up out of it. */
export function PopButton({ label, title, icon, children }: { label: string; title: string; icon: ReactNode; children: ReactNode }) {
  /** Where the pane stands, measured from the bottom right, while it is open. */
  const [shown, setShown] = useState<{ right: number; bottom: number }>();
  const place = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!shown) return;
    const away = (event: Event) => {
      const { target } = event;
      // Its own menus open above everything else.
      const inside = target instanceof Node && (place.current?.contains(target) || pane.current?.contains(target));
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !inside) setShown(undefined);
    };
    for (const type of ['pointerdown', 'keydown', 'resize']) addEventListener(type, away);
    return () => {
      for (const type of ['pointerdown', 'keydown', 'resize']) removeEventListener(type, away);
    };
  }, [shown]);
  return (
    <div className="pop-place" ref={place}>
      <button
        type="button"
        className="icon-button large"
        aria-label={label}
        aria-expanded={shown !== undefined}
        title={title}
        onClick={() => {
          if (shown || !place.current) return setShown(undefined);
          const box = place.current.getBoundingClientRect();
          playTouch('open');
          // Never past the left edge of a small window.
          setShown({ right: Math.max(16, Math.min(innerWidth - 400, innerWidth - box.right)), bottom: innerHeight - box.top + 14 });
        }}
      >
        {icon}
      </button>
      {shown &&
        createPortal(
          // Beside the bar rather than in it: glass inside glass can't see the world behind.
          <Glass ref={pane} className="pop" style={shown} role="group" aria-label={title}>
            {children}
          </Glass>,
          document.querySelector('main') as HTMLElement,
        )}
    </div>
  );
}
