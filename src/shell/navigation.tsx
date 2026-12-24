import {
  Armchair,
  AudioLines,
  Award,
  BookOpen,
  ChartNoAxesColumn,
  Globe,
  House,
  type LucideIcon,
  PanelLeft,
  PlaneTakeoff,
  Plane,
  Radar,
  Settings,
  Ticket,
} from 'lucide-react';
import { Flow } from '../glass/flow';
import { Glass } from '../glass/glass';
import { change, open, type Screen, usePreferences, useScreen, useSession } from '../lib/state';

export const SCREENS: { screen: Screen; label: string; icon: LucideIcon; group: number }[] = [
  { screen: 'home', label: 'Home', icon: House, group: 0 },
  { screen: 'create', label: 'Create flight', icon: Ticket, group: 0 },
  { screen: 'flight', label: 'Active flight', icon: PlaneTakeoff, group: 0 },
  { screen: 'earth', label: 'Explore Earth', icon: Globe, group: 1 },
  { screen: 'radar', label: 'Live radar', icon: Radar, group: 1 },
  { screen: 'aircraft', label: 'Aircraft library', icon: Plane, group: 2 },
  { screen: 'cabin', label: 'Cabins and seats', icon: Armchair, group: 2 },
  { screen: 'sound', label: 'Sound library', icon: AudioLines, group: 2 },
  { screen: 'log', label: 'FlightLog', icon: BookOpen, group: 3 },
  { screen: 'statistics', label: 'Statistics', icon: ChartNoAxesColumn, group: 3 },
  { screen: 'achievements', label: 'Achievements', icon: Award, group: 3 },
  { screen: 'settings', label: 'Settings', icon: Settings, group: 4 },
];

export function Navigation() {
  const screen = useScreen();
  const { sidebarOpen } = usePreferences();
  const flying = useSession() !== null;
  return (
    <Glass className="navigation" holds={sidebarOpen ? 'text' : 'icons'} data-open={sidebarOpen} role="navigation" aria-label="Screens">
      <button
        type="button"
        className="nav-item nav-toggle"
        aria-expanded={sidebarOpen}
        aria-label={sidebarOpen ? 'Show icons only' : 'Show names'}
        data-tip="Show names"
        onClick={() => change({ sidebarOpen: !sidebarOpen })}
      >
        <PanelLeft />
        <span>Hide names</span>
      </button>
      <Flow axis="y" selected={screen} className="nav-items">
        {SCREENS.map(({ screen: to, label, icon: Icon, group }, index) => (
          <button
            key={to}
            type="button"
            className="nav-item"
            data-group-start={index > 0 && SCREENS[index - 1]?.group !== group}
            data-last={to === 'settings'}
            data-tip={label}
            data-flow={screen === to ? 'on' : 'off'}
            aria-label={to === 'flight' && flying ? `${label}, in progress` : label}
            aria-current={screen === to ? 'page' : undefined}
            onClick={() => open(to)}
          >
            <Icon />
            <span>{label}</span>
            {to === 'flight' && flying && <i className="nav-live" />}
          </button>
        ))}
      </Flow>
    </Glass>
  );
}
