import { X } from 'lucide-react';
import { useEffect } from 'react';
import { Backdrop } from '../earth/backdrop';
import { FrostedTone, Glass } from '../glass/glass';
import { api } from '../ipc';
import { attempt, change, current, dismissProblem, open, useProblem, useScreen } from '../lib/state';
import { AchievementsScreen } from '../screens/achievements';
import { CabinScreen } from '../screens/cabin';
import { CreateScreen } from '../screens/create';
import { ExploreScreen } from '../screens/explore';
import { FlightScreen } from '../screens/flight';
import { HomeScreen } from '../screens/home';
import { LibraryScreen } from '../screens/library';
import { LogScreen } from '../screens/log';
import { RadarScreen } from '../screens/radar';
import { SettingsScreen } from '../screens/settings';
import { SoundScreen } from '../screens/sound';
import { StatisticsScreen } from '../screens/statistics';
import { useFlightSound } from '../sound/use-flight-sound';
import { useMoments } from './moments';
import { immerse, isImmersed, LeaveFullscreen } from './fullscreen';
import { Navigation, SCREENS } from './navigation';
import { TitleBar } from './title-bar';

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && target.closest('input, textarea, select, button, dialog') !== null;

function onKey(event: KeyboardEvent) {
  const { preferences, session, screen } = current();
  if (event.key === 'F11') void immerse(!isImmersed());
  else if (event.key === 'Escape' && isImmersed()) void immerse(false);
  else if (event.ctrlKey && event.key === ',') open('settings');
  else if (event.ctrlKey && event.key.toLowerCase() === 'b')
    change({ sidebarOpen: !preferences.sidebarOpen });
  else if (event.ctrlKey && /^[1-9]$/.test(event.key)) {
    const entry = SCREENS[Number(event.key) - 1];
    if (entry) open(entry.screen);
  } else if (event.key === ' ' && screen === 'flight' && session && !isTyping(event.target))
    void attempt(session.pausedAt === null ? api.pause() : api.resume());
  else return;
  event.preventDefault();
}

export function App() {
  const screen = useScreen();
  useFlightSound();
  useMoments();
  useEffect(() => {
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
      <FrostedTone />
      <Backdrop />
      <TitleBar />
      <Navigation />
      <main className="screen" key={screen}>
        {screen === 'home' ? (
          <HomeScreen />
        ) : screen === 'create' ? (
          <CreateScreen />
        ) : screen === 'earth' ? (
          <ExploreScreen />
        ) : screen === 'radar' ? (
          <RadarScreen />
        ) : screen === 'flight' ? (
          <FlightScreen />
        ) : screen === 'aircraft' ? (
          <LibraryScreen />
        ) : screen === 'cabin' ? (
          <CabinScreen />
        ) : screen === 'sound' ? (
          <SoundScreen />
        ) : screen === 'log' ? (
          <LogScreen />
        ) : screen === 'statistics' ? (
          <StatisticsScreen />
        ) : screen === 'settings' ? (
          <SettingsScreen />
        ) : (
          <AchievementsScreen />
        )}
      </main>
      <LeaveFullscreen />
      <Problem />
    </>
  );
}

function Problem() {
  const problem = useProblem();
  if (!problem) return null;
  return (
    <Glass className="problem" role="alert">
      <p>{problem}</p>
      <button type="button" className="icon-button" aria-label="Dismiss" onClick={dismissProblem}>
        <X />
      </button>
    </Glass>
  );
}
