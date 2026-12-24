import { getCurrentWindow } from '@tauri-apps/api/window';
import { Maximize, Minimize } from 'lucide-react';
import { attempt, current, setImmersed, useImmersed } from '../lib/state';

/** Fills the screen with the picture. Panels go away until it ends. */
export async function immerse(on: boolean) {
  setImmersed(on);
  await attempt(getCurrentWindow().setFullscreen(on));
}

/** For F11 and Escape. */
export const isImmersed = () => current().immersed;

export function FullscreenButton() {
  return (
    <button
      type="button"
      className="icon-button"
      aria-label="Full screen"
      title="Full screen (F11)"
      onClick={() => void immerse(true)}
    >
      <Maximize />
    </button>
  );
}

/** Stays faint until the pointer comes near. */
export function LeaveFullscreen() {
  if (!useImmersed()) return null;
  return (
    <button type="button" className="button leave-fullscreen" onClick={() => void immerse(false)}>
      <Minimize />
      Leave full screen
    </button>
  );
}
