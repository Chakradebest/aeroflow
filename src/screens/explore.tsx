import { Minus, Plus, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AirportField } from '../components/airport-field';
import { Segmented, Switch } from '../components/controls';
import { Glass } from '../glass/glass';
import { Toolbar } from '../glass/toolbar';
import { change, open, useKeys, usePreferences } from '../lib/state';
import { FullscreenButton } from '../shell/fullscreen';
import { watchConnection } from '../world/pool';
import type { Look, Mode, View, World } from '../world/world';
import { WorldView } from '../world/world-view';
import { Tones } from './map-look';

const MODES: { value: Mode; label: string; online: boolean }[] = [
  { value: 'satellite', label: 'Satellite', online: false },
  { value: 'map', label: 'Map', online: true },
  { value: 'terrain', label: 'Terrain', online: true },
  { value: 'minimal', label: 'Minimal', online: true },
  { value: 'night', label: 'Night', online: false },
];

/** Places worth a visit where everything is at its best: sharp photos, hills or tall buildings. */
const VISITS = [
  { name: 'Manhattan', lon: -74.03, lat: 40.689, height: 620, heading: 42, pitch: -11 },
  { name: 'Amsterdam', lon: 4.8855, lat: 52.3625, height: 420, heading: 18, pitch: -20 },
  { name: 'Matterhorn', lon: 7.737, lat: 46.012, height: 3050, heading: 238, pitch: 1 },
  { name: 'Shibuya', lon: 139.693, lat: 35.651, height: 620, heading: 38, pitch: -20 },
  { name: 'Barcelona', lon: 2.152, lat: 41.386, height: 640, heading: 42, pitch: -18 },
  { name: 'Grand Canyon', lon: -112.13, lat: 36.045, height: 2700, heading: 22, pitch: -9 },
];

/** Chosen once per run, and kept while going from screen to screen. */
let chosen: Look = {
  mode: 'satellite',
  color: 'vivid',
  buildings: true,
  places: true,
  airports: true,
  borders: true,
  roads: false,
  realLight: false,
};

export function ExploreScreen() {
  const { online, mapColor } = usePreferences();
  const keys = useKeys();
  const world = useRef<World>(null);
  const [look, setLook] = useState(chosen);
  const [view, setView] = useState<View>();
  const [problem, setProblem] = useState('');
  const [connected, setConnected] = useState(true);
  useEffect(() => watchConnection(setConnected), []);
  const start = useMemo<View>(
    () => ({ lon: -new Date().getTimezoneOffset() / 4, lat: 20, height: 16_000_000 }),
    [],
  );
  const set = (changes: Partial<Look>) => {
    chosen = { ...look, ...changes };
    setLook(chosen);
    setProblem('');
  };
  const cities = keys.google || keys.cesium;
  const modes = [
    ...MODES.filter((mode) => online || !mode.online),
    ...(online && cities ? [{ value: 'cities' as const, label: 'Photo cities' }] : []),
  ];
  // A mode that was chosen may need a connection or key that is gone.
  const shown = useMemo(
    () => ({ ...look, color: mapColor, ...(!modes.some(({ value }) => value === look.mode) && { mode: 'satellite' as const }) }),
    // biome-ignore lint/correctness/useExhaustiveDependencies: `modes` follows from these.
    [look, online, cities, mapColor],
  );

  return (
    <div className="explore">
      <WorldView ref={world} look={shown} start={start} onView={setView} onProblem={setProblem} />
      <Glass className="explore-panel">
        <AirportField
          label="Go to"
          value={null}
          icon={<Search />}
          onChange={(place) => void world.current?.goTo(place, 4500)}
        />
        <Segmented
          label="View"
          value={shown.mode}
          options={modes}
          onChange={(mode: Mode) => set({ mode })}
        />
        {shown.mode === 'satellite' && <Tones label="Colors" value={mapColor} onChange={(color) => change({ mapColor: color })} />}
        {online ? (
          <>
            <div className="explore-switches">
              <Choice label="3D buildings" value={look.buildings} onChange={(buildings) => set({ buildings })} />
              <Choice label="Place names" value={look.places} onChange={(places) => set({ places })} />
              <Choice label="Airports" value={look.airports} onChange={(airports) => set({ airports })} />
              {shown.mode === 'satellite' && (
                <>
                  <Choice label="Borders" value={look.borders} onChange={(borders) => set({ borders })} />
                  <Choice label="Roads" value={look.roads} onChange={(roads) => set({ roads })} />
                </>
              )}
              <Choice label="Real daylight up close" value={look.realLight} onChange={(realLight) => set({ realLight })} />
            </div>
            <div className="visits">
              {VISITS.map(({ name, ...view }) => (
                <button key={name} type="button" className="link" onClick={() => void world.current?.visit(view)}>
                  {name}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="consent">
            <h2>See cities and mountains up close</h2>
            <p>
              Photos, terrain and buildings come from public map services in Europe, the US and Japan.
              They see your IP address and which places you look at.
            </p>
            <button type="button" className="button primary" onClick={() => change({ online: true })}>
              Turn on online maps
            </button>
          </div>
        )}
        {(problem || (online && !connected)) && (
          <p className="warning" role="alert">
            {problem || "Map services aren't answering. Check your connection."}
          </p>
        )}
        {online && !cities && (
          <p className="hint">
            Photo cities as in Google Earth need a key of your own.{' '}
            <button type="button" className="link" onClick={() => open('settings')}>
              Add one in Settings
            </button>
          </p>
        )}
      </Glass>
      <Toolbar className="explore-place" label="View">
        <button type="button" className="icon-button" aria-label="Zoom in" onClick={() => world.current?.zoomBy(0.6)}>
          <Plus />
        </button>
        <button type="button" className="icon-button" aria-label="Zoom out" onClick={() => world.current?.zoomBy(1.7)}>
          <Minus />
        </button>
        <FullscreenButton />
        <span className="figure" aria-live="off">
          {view ? whereabouts(view) : 'Opening'}
        </span>
      </Toolbar>
    </div>
  );
}

const Choice = ({ label, value, onChange }: { label: string; value: boolean; onChange: (on: boolean) => void }) => (
  <div>
    {label}
    <Switch label={label} checked={value} onChange={onChange} />
  </div>
);

export function whereabouts({ lon, lat, height }: View): string {
  const side = (value: number, plus: string, minus: string) =>
    `${Math.abs(value).toFixed(height < 50_000 ? 3 : 1)}° ${value < 0 ? minus : plus}`;
  const high =
    height < 10_000 ? `${Math.round(height / 10) * 10} m` : `${Math.round(height / 1000).toLocaleString()} km`;
  return `${side(lat, 'N', 'S')}, ${side(lon, 'E', 'W')}, ${high} up`;
}
