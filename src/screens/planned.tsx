import { Glass } from '../glass/glass';
import { open, type Screen } from '../lib/state';

/** Screens that aren't built yet say so, instead of showing something that looks finished. */
const PLANNED: Partial<Record<Screen, { title: string; what: string; milestone: number }>> = {
  radar: {
    title: 'Live radar',
    what: 'Real aircraft in the air right now, from a licensed flight data provider.',
    milestone: 4,
  },
  aircraft: {
    title: 'Aircraft library',
    what: 'Aircraft models and liveries, each with its source, license and accuracy.',
    milestone: 5,
  },
  cabin: {
    title: 'Cabins and seats',
    what: 'Seat maps, the view from each window seat, and a walk through the cabin.',
    milestone: 6,
  },
  sound: {
    title: 'Sound library',
    what: 'Cabin ambience, weather and noise, with a mixer and presets.',
    milestone: 7,
  },
  statistics: {
    title: 'Statistics',
    what: 'Trends by week and month. Home already shows today and this week.',
    milestone: 8,
  },
  achievements: {
    title: 'Achievements',
    what: 'Optional milestones for the flights you complete.',
    milestone: 8,
  },
};

export function PlannedScreen({ screen }: { screen: Screen }) {
  const planned = PLANNED[screen];
  if (!planned) return null;
  return (
    <div className="centered">
      <Glass className="notice">
        <h1>{planned.title}</h1>
        <p>{planned.what}</p>
        <p className="hint">Not built yet. It comes with milestone {planned.milestone} of 9.</p>
        <button type="button" className="button" onClick={() => open('home')}>
          Go to Home
        </button>
      </Glass>
    </div>
  );
}
