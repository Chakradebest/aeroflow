import { getCurrentWindow } from '@tauri-apps/api/window';
import { Maximize2, Pause, Play, X } from 'lucide-react';
import { Figures } from '../components/figures';
import { goalOf } from '../flight/draft';
import { api } from '../ipc';
import { attempt, useSession } from '../lib/state';
import { clock, clockSeconds, elapsedMs, positionAt } from '../lib/time';
import { useNow } from '../lib/use-now';

/** The small window that stays above the others. */
export function Panel() {
  const session = useSession();
  const paused = session?.pausedAt != null;
  const now = useNow(!paused);
  const position = session && positionAt(session.phases, elapsedMs(session, now));
  const share = position ? position.into / (position.phase.secs * 1000) : 0;
  const { flight } = session ?? {};
  return (
    <main className="panel" data-tauri-drag-region>
      <time className="panel-clock" data-tauri-drag-region>
        <Figures>{session ? clock(clockSeconds(session, now)) : '--:--'}</Figures>
      </time>
      <div data-tauri-drag-region>
        <b data-tauri-drag-region>{session ? session.task || 'Focus flight' : 'No flight'}</b>
        <small data-tauri-drag-region>
          {!session
            ? 'Start one in AeroFlow'
            : paused
              ? 'On hold'
              : position && position.phase.kind !== 'focus'
                ? 'Break'
                : flight
                  ? `${flight.from.code} – ${goalOf(flight).code}`
                  : 'Focus'}
        </small>
      </div>
      <span className="panel-buttons">
        {session && !session.interrupted && (
          <button type="button" className="icon-button" aria-label={paused ? 'Resume' : 'Pause'} onClick={() => void attempt(paused ? api.resume() : api.pause())}>
            {paused ? <Play /> : <Pause />}
          </button>
        )}
        <button type="button" className="icon-button" aria-label="Open AeroFlow" onClick={() => void api.showMain()}>
          <Maximize2 />
        </button>
        <button type="button" className="icon-button" aria-label="Close this panel" onClick={() => void getCurrentWindow().close()}>
          <X />
        </button>
      </span>
      <i style={{ width: `${share * 100}%` }} />
    </main>
  );
}
