/** What every screen shares: settings, the session in progress, and which screen is open. */
import { useSyncExternalStore } from 'react';
import { api, type Finished, type KeyOwner, type Keys, type Preferences, type Session } from '../ipc';
import { type Draft, EMPTY } from '../flight/draft';
import { applyTheme, type Theme } from '../theme/themes';

export type Screen =
  | 'home'
  | 'create'
  | 'flight'
  | 'earth'
  | 'radar'
  | 'aircraft'
  | 'cabin'
  | 'sound'
  | 'log'
  | 'statistics'
  | 'achievements'
  | 'settings';

interface State {
  preferences: Preferences;
  theme: Theme;
  session: Session | null;
  /** The session that just ended by itself, until something else is started. */
  landed: Finished | null;
  screen: Screen;
  draft: Draft;
  keys: Keys;
  /** In flight: the whole globe, or the view from the aircraft. */
  outside: boolean;
  /** Full screen, with only the picture and the time. */
  immersed: boolean;
  /** Something went wrong that the user should know about. */
  problem: string;
  version: string;
  /** Whether the Earth can be drawn on this computer. */
  earthWorks: boolean;
}

let state: State;
const watchers = new Set<() => void>();
const reducesMotion = matchMedia('(prefers-reduced-motion: reduce)');

function update(change: Partial<State>) {
  state = { ...state, ...change };
  for (const watcher of watchers) watcher();
}

function usePart<T>(pick: (state: State) => T): T {
  return useSyncExternalStore(
    (watcher) => {
      watchers.add(watcher);
      return () => watchers.delete(watcher);
    },
    () => pick(state),
  );
}

export const usePreferences = () => usePart((s) => s.preferences);
export const useTheme = () => usePart((s) => s.theme);
export const useSession = () => usePart((s) => s.session);
export const useLanded = () => usePart((s) => s.landed);
export const useScreen = () => usePart((s) => s.screen);
export const useKeys = () => usePart((s) => s.keys);
export const useImmersed = () => usePart((s) => s.immersed);
export const useOutside = () => usePart((s) => s.outside);
export const useDraft = () => usePart((s) => s.draft);
export const useProblem = () => usePart((s) => s.problem);
export const useVersion = () => usePart((s) => s.version);
export const useEarthWorks = () => usePart((s) => s.earthWorks);
export const current = () => state;

export const open = (screen: Screen) => update({ screen });
export const setDraft = (draft: Draft) => update({ draft });
export const setImmersed = (immersed: boolean) => {
  document.documentElement.dataset.immersed = String(immersed);
  update({ immersed });
};
export const lookOutside = (outside: boolean) => update({ outside });
export const dismissProblem = () => update({ problem: '' });
export const setEarthWorks = (earthWorks: boolean) => update({ earthWorks });

/** Runs something that may fail, and says so instead of failing silently. */
export async function attempt<T>(work: Promise<T>): Promise<T | undefined> {
  try {
    const result = await work;
    if (state.problem) dismissProblem();
    return result;
  } catch (error) {
    update({ problem: String(error) });
    return undefined;
  }
}

export async function load(): Promise<void> {
  const { preferences, session, version } = await api.boot();
  const theme = applyTheme(preferences, reducesMotion.matches);
  state = {
    preferences,
    theme,
    session,
    landed: null,
    screen: 'home',
    draft: EMPTY,
    keys: await api.keys().catch(() => ({ google: false, cesium: false })),
    outside: false,
    immersed: false,
    problem: '',
    version,
    earthWorks: true,
  };
  await api.onSession((next) => update({ session: next, ...(next && { landed: null }) }));
  await api.onLanded((landed) => update({ landed }));
  reducesMotion.addEventListener('change', () =>
    update({ theme: applyTheme(state.preferences, reducesMotion.matches) }),
  );
}

let saving = 0;

function show(preferences: Preferences) {
  update({ preferences, theme: applyTheme(preferences, reducesMotion.matches) });
}

/** Shows a change at once, and saves when the user stops dragging or typing. */
export function change(changes: Partial<Preferences>) {
  show({ ...state.preferences, ...changes });
  clearTimeout(saving);
  saving = window.setTimeout(save, 250);
}

function save() {
  saving = 0;
  void attempt(api.savePreferences(state.preferences));
}

// Closing the window right after a change must not lose it.
addEventListener('pagehide', () => saving && save());
addEventListener('blur', () => {
  if (!saving) return;
  clearTimeout(saving);
  save();
});

export async function saveKey(owner: KeyOwner, key: string): Promise<boolean> {
  const keys = await attempt(api.setKey(owner, key));
  if (keys) update({ keys });
  return Boolean(keys);
}

export async function importPreferences(): Promise<boolean> {
  const imported = await attempt(api.importPreferences());
  if (imported) show(imported);
  return Boolean(imported);
}
