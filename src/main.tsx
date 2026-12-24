import '@fontsource/b612-mono/latin-400.css';
import './styles/base.css';
import './styles/glass.css';
import './styles/controls.css';
import './styles/screens.css';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { createRoot } from 'react-dom/client';
import { api } from './ipc';
import './lib/platform';
import { keepJournal } from './lib/journal';
import { load } from './lib/state';
import { startTouch } from './glass/touch';
import { App } from './shell/app';
import { Panel } from './shell/panel';

keepJournal();
const root = createRoot(document.getElementById('root') as HTMLElement);
try {
  await load();
  // The small window shows the same session in another way.
  startTouch();
  const small = location.hash === '#panel';
  document.documentElement.dataset.window = small ? 'panel' : 'main';
  root.render(small ? <Panel /> : <App />);
} catch (error) {
  console.error(error);
  root.render(
    <main className="failed">
      <h1>AeroFlow couldn't open its data</h1>
      <p>{String(error)}</p>
      <p>Nothing was deleted. Restart AeroFlow, or look at the file yourself.</p>
      <div className="row">
        <button type="button" className="button primary" onClick={() => location.reload()}>
          Try again
        </button>
        <button type="button" className="button" onClick={() => void api.openDataFolder()}>
          Open data folder
        </button>
        <button type="button" className="button" onClick={() => void getCurrentWindow().close()}>
          Close
        </button>
      </div>
    </main>,
  );
}
// Shown only now, so there is never an empty white window.
requestAnimationFrame(() => void getCurrentWindow().show());
