import { useId } from 'react';
import { Segmented, Switch } from '../components/controls';
import type { Preferences, Tone } from '../ipc';
import { change, usePreferences } from '../lib/state';
import { playTouch } from '../sound/touch';

const TONES: { value: Tone; label: string }[] = [
  { value: 'vivid', label: 'Vivid' },
  { value: 'natural', label: 'Natural' },
  { value: 'mono', label: 'Mono' },
  { value: 'midnight', label: 'Midnight' },
  { value: 'vintage', label: 'Vintage' },
];

/** How the Earth is colored, each as a small Earth of its own. */
export function Tones({ label, value, onChange }: { label: string; value: Tone; onChange: (tone: Tone) => void }) {
  const name = useId();
  return (
    <div className="tones" role="radiogroup" aria-label={label}>
      {TONES.map((tone) => (
        <label key={tone.value} className="tone" data-tone={tone.value}>
          <input
            type="radio"
            name={name}
            checked={value === tone.value}
            onChange={() => {
              playTouch('select');
              onChange(tone.value);
            }}
          />
          <span />
          {tone.label}
        </label>
      ))}
    </div>
  );
}

/** What the Earth looks like in flight. */
export function MapLook() {
  const { mapMode, mapColor, mapNames, mapBorders, mapRoads } = usePreferences();
  return (
    <>
      <Segmented
        label="Kind of map"
        value={mapMode}
        options={[
          { value: 'satellite', label: 'Satellite' },
          { value: 'map', label: 'Map' },
          { value: 'terrain', label: 'Terrain' },
          { value: 'minimal', label: 'Minimal' },
          { value: 'night', label: 'Night' },
        ]}
        onChange={(next: Preferences['mapMode']) => change({ mapMode: next })}
      />
      {mapMode === 'satellite' && <Tones label="Colors" value={mapColor} onChange={(next) => change({ mapColor: next })} />}
      <div className="explore-switches">
        <div>
          Names and airports
          <Switch label="Names and airports" checked={mapNames} onChange={(next) => change({ mapNames: next })} />
        </div>
        <div>
          Borders
          <Switch label="Borders" checked={mapBorders} onChange={(next) => change({ mapBorders: next })} />
        </div>
        <div>
          Roads
          <Switch label="Roads" checked={mapRoads} onChange={(next) => change({ mapRoads: next })} />
        </div>
      </div>
    </>
  );
}
