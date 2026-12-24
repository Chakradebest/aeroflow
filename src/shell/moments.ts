import { useEffect, useRef } from 'react';
import { current, useLanded, useSession } from '../lib/state';
import { still } from '../glass/spring';
import { playMoment } from '../sound/touch';

/** Chimes for what happens to a flight, and paper in the air when one is completed. */
export function useMoments(): void {
  const session = useSession();
  const landed = useLanded();
  const before = useRef({ started: session?.startedAt, paused: session?.pausedAt != null });
  const started = session?.startedAt;
  const paused = session?.pausedAt != null;
  useEffect(() => {
    const { current: was } = before;
    before.current = { started, paused };
    if (started === undefined) return;
    if (was.started === undefined) playMoment('takeoff');
    else if (was.paused !== paused) playMoment(paused ? 'hold' : 'resume');
  }, [started, paused]);
  useEffect(() => {
    if (!landed) return;
    playMoment('landed');
    if (current().preferences.playful) celebrate();
  }, [landed]);
}

const between = (low: number, high: number) => low + Math.random() * (high - low);
const COLORS = ['var(--accent)', 'var(--text)', 'var(--air)', '#ff8a5c', '#ffd23f'];

/** Paper planes and bits of boarding pass rise from the bottom and drift away. */
function celebrate(): void {
  if (still() || document.hidden) return;
  const reach = Math.min(innerHeight * 0.62, 520);
  for (const share of [0.2, 0.5, 0.8])
    for (let i = 0; i < 18; i++) {
      const piece = document.createElement('span');
      piece.className = i % 3 ? 'piece' : 'piece ticket';
      piece.ariaHidden = 'true';
      Object.assign(piece.style, { left: `${innerWidth * share}px`, top: `${innerHeight * 0.8}px`, color: COLORS[i % COLORS.length] });
      document.body.append(piece);
      const angle = between(-Math.PI * 0.9, -Math.PI * 0.1);
      const far = between(reach * 0.4, reach);
      const [dx, dy, turn] = [Math.cos(angle) * far, Math.sin(angle) * far, between(-540, 540)];
      const flight = piece.animate(
        [
          { transform: 'translate(0, 0) scale(0.4)', opacity: 1, easing: 'cubic-bezier(0,0,.3,1)' },
          { transform: `translate(${dx}px, ${dy}px) rotate(${turn / 2}deg)`, opacity: 1, offset: 0.4, easing: 'cubic-bezier(.5,0,1,.6)' },
          { transform: `translate(${dx * 1.4}px, ${dy + reach * 1.4}px) rotate(${turn}deg)`, opacity: 0 },
        ],
        { duration: between(1700, 3000) },
      );
      const gone = () => piece.remove();
      flight.finished.then(gone, gone);
    }
}
