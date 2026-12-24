import { getCurrentWindow } from '@tauri-apps/api/window';
import { Copy, Minus, PictureInPicture2, Square, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../ipc';
import { attempt, usePreferences } from '../lib/state';
import { iconUrl } from '../theme/icons';

export function TitleBar() {
  const { icon } = usePreferences();
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    const look = () => void getCurrentWindow().isMaximized().then(setMaximized);
    look();
    addEventListener('resize', look);
    return () => removeEventListener('resize', look);
  }, []);
  const window = getCurrentWindow();
  return (
    <header className="title-bar" data-tauri-drag-region>
      <span className="title-bar-name" data-tauri-drag-region>
        <img src={iconUrl(icon)} alt="" />
        AeroFlow
      </span>
      <div className="window-buttons">
        <button type="button" aria-label="Small window" title="Small window that stays on top" onClick={() => void attempt(api.showPanel())}>
          <PictureInPicture2 />
        </button>
        <button type="button" aria-label="Minimize" onClick={() => void window.minimize()}>
          <Minus />
        </button>
        <button
          type="button"
          aria-label={maximized ? 'Restore' : 'Maximize'}
          onClick={() => void window.toggleMaximize()}
        >
          {maximized ? <Copy /> : <Square />}
        </button>
        <button type="button" aria-label="Close" className="close" onClick={() => void window.close()}>
          <X />
        </button>
      </div>
    </header>
  );
}
