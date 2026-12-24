import { type ReactNode, useState } from 'react';
import { NumberField, Segmented, Setting, Slider, Switch } from '../components/controls';
import { Glass } from '../glass/glass';
import { api, type KeyOwner, type Preferences, type ThemeName } from '../ipc';
import {
  attempt,
  change,
  importPreferences,
  saveKey,
  useEarthWorks,
  useKeys,
  usePreferences,
  useTheme,
  useVersion,
} from '../lib/state';
import { CHROMIUM, KEY_STORE, SYSTEM_NAME } from '../lib/platform';
import { THEMES } from '../theme/themes';

const SECTIONS = ['Appearance', 'Earth', 'Focus', 'General'] as const;
type Section = (typeof SECTIONS)[number];

export function SettingsScreen() {
  const [section, setSection] = useState<Section>('Appearance');
  return (
    <Glass className="sheet">
      <div className="sheet-head">
        <h1>Settings</h1>
        <Segmented
          label="Section"
          options={SECTIONS.map((name) => ({ value: name, label: name }))}
          value={section}
          onChange={setSection}
        />
      </div>
      <div className="scroll" key={section}>
        {section === 'Appearance' && <Appearance />}
        {section === 'Earth' && <EarthSettings />}
        {section === 'Focus' && <Focus />}
        {section === 'General' && <General />}
      </div>
    </Glass>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="group">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Appearance() {
  const preferences = usePreferences();
  const { accent } = useTheme();
  const { theme, surface, motion } = preferences;
  const custom = preferences.customBackground;
  const names = [...Object.keys(THEMES), 'custom'] as ThemeName[];
  return (
    <>
      <Group title="Theme">
        <div className="themes" role="radiogroup" aria-label="Theme">
          {names.map((name) => {
            const look = name === 'custom' ? undefined : THEMES[name];
            return (
              <label key={name} className="theme">
                <input
                  type="radio"
                  name="theme"
                  checked={theme === name}
                  onChange={() => change({ theme: name })}
                />
                <span
                  className="theme-sky"
                  style={
                    {
                      '--sky': look?.canvas ?? custom,
                      '--rim': look?.air ?? '#ffffff',
                      '--pane': look?.tint ?? custom,
                      '--mark': look?.accent ?? accent,
                    } as React.CSSProperties
                  }
                >
                  <i />
                  <b />
                </span>
                {look?.label ?? 'Custom'}
              </label>
            );
          })}
        </div>
        {theme === 'custom' && (
          <>
            <Setting label="Background" hint="The sky and the glass are mixed from this color.">
              <input
                type="color"
                aria-label="Background"
                value={custom}
                onChange={(event) => change({ customBackground: event.target.value })}
              />
            </Setting>
            <Setting label="Light surfaces">
              <Switch
                label="Light surfaces"
                checked={preferences.customLight}
                onChange={(customLight) => change({ customLight })}
              />
            </Setting>
          </>
        )}
        <Setting
          label="Accent color"
          hint="For progress, focus and selection. Adjusted if it would be hard to see."
        >
          <span className="row">
            {preferences.accent && (
              <button type="button" className="link" onClick={() => change({ accent: '' })}>
                Use the theme's
              </button>
            )}
            <input
              type="color"
              aria-label="Accent color"
              value={preferences.accent || accent}
              onChange={(event) => change({ accent: event.target.value })}
            />
          </span>
        </Setting>
      </Group>
      <Group title="Glass">
        <Setting
          label="Material"
          hint={surface === 'liquid' && !CHROMIUM ? `On ${SYSTEM_NAME} liquid glass looks frosted, because its web engine can't bend light.` : MATERIAL[surface]}
        >
          <Segmented
            label="Material"
            value={surface}
            options={[
              { value: 'liquid', label: 'Liquid' },
              { value: 'frosted', label: 'Frosted' },
              { value: 'solid', label: 'Solid' },
            ]}
            onChange={(next: Preferences['surface']) => change({ surface: next })}
          />
        </Setting>
        <Setting label="Transparency" hint="Stops where text would become hard to read.">
          <Slider
            label="Transparency"
            value={preferences.transparency}
            disabled={surface === 'solid'}
            onChange={(transparency) => change({ transparency })}
          />
        </Setting>
        <Setting label="Blur">
          <Slider
            label="Blur"
            value={preferences.blur}
            disabled={surface === 'solid'}
            onChange={(blur) => change({ blur })}
          />
        </Setting>
        <Setting label="Refraction" hint="How far the rim bends what is behind it.">
          <Slider
            label="Refraction"
            value={preferences.refraction}
            disabled={surface !== 'liquid'}
            onChange={(refraction) => change({ refraction })}
          />
        </Setting>
      </Group>
      <Group title="Size and motion">
        <Setting label="Interface size">
          <Segmented
            label="Interface size"
            value={preferences.scale}
            options={[90, 100, 115, 130, 150].map((value) => ({ value, label: `${value}%` }))}
            onChange={(scale) => change({ scale })}
          />
        </Setting>
        <Setting label="Motion" hint={`System follows the animation setting in ${SYSTEM_NAME}.`}>
          <Segmented
            label="Motion"
            value={motion}
            options={[
              { value: 'system', label: 'System' },
              { value: 'full', label: 'Full' },
              { value: 'reduced', label: 'Reduced' },
            ]}
            onChange={(next: Preferences['motion']) => change({ motion: next })}
          />
        </Setting>
        <Setting label="Animation intensity" hint="Lower is shorter and quicker.">
          <Slider
            label="Animation intensity"
            value={preferences.motionAmount}
            min={10}
            step={5}
            disabled={motion === 'reduced'}
            onChange={(motionAmount) => change({ motionAmount })}
          />
        </Setting>
      </Group>
    </>
  );
}

const MATERIAL = {
  liquid: 'Bends light at the edge. Uses the graphics card most.',
  frosted: 'Blurs what is behind it.',
  solid: 'Nothing shows through. Lightest on the computer.',
};

function EarthSettings() {
  const { earthQuality, earthTurns, earthClouds, frameRate, renderScale, shadows, smoothEdges } = usePreferences();
  const works = useEarthWorks();
  return (
    <>
    <OnlineMaps />
    <Group title="Earth">
      {!works && (
        <p className="warning">
          The Earth can't be drawn on this computer, because WebGL isn't available. Everything else
          works without it.
        </p>
      )}
      <Setting label="Quality" hint={QUALITY[earthQuality]}>
        <Segmented
          label="Quality"
          value={earthQuality}
          options={[
            { value: 'low', label: 'Low' },
            { value: 'medium', label: 'Medium' },
            { value: 'high', label: 'High' },
            { value: 'ultra', label: 'Ultra' },
          ]}
          onChange={(next: Preferences['earthQuality']) => change({ earthQuality: next })}
        />
      </Setting>
      <Setting label="Resolution" hint="For aircraft, cabins and the Earth up close. Lower is faster.">
        <Slider label="Resolution" min={50} max={150} step={10} value={renderScale} onChange={(next) => change({ renderScale: next })} />
      </Setting>
      <Setting label="Shadows" hint="Of buildings, and of sunlight in the cabin.">
        <Switch label="Shadows" checked={shadows} onChange={(next) => change({ shadows: next })} />
      </Setting>
      <Setting label="Smooth edges">
        <Switch label="Smooth edges" checked={smoothEdges} onChange={(next) => change({ smoothEdges: next })} />
      </Setting>
      <Setting label="Frame rate" hint="The timer doesn't depend on this.">
        <Segmented
          label="Frame rate"
          value={frameRate}
          options={[15, 30, 60, 120].map((value) => ({ value, label: String(value) }))}
          onChange={(next) => change({ frameRate: next })}
        />
      </Setting>
      <Setting label="Turn slowly" hint="Off also stops drawing while nothing changes.">
        <Switch
          label="Turn slowly"
          checked={earthTurns}
          onChange={(next) => change({ earthTurns: next })}
        />
      </Setting>
      <Setting label="Clouds" hint="One typical day of clouds, not today's weather.">
        <Switch
          label="Clouds"
          checked={earthClouds}
          onChange={(next) => change({ earthClouds: next })}
        />
      </Setting>
      <p className="hint">
        Day, night and dusk are where they are right now. The pictures themselves are composites,
        not live images. Land and sea: Blue Marble Next Generation, NASA Earth Observatory. City
        lights: Black Marble 2016, NASA Earth Observatory. Clouds: Solar System Scope, CC BY 4.0,
        adapted.
      </p>
    </Group>
    <Group title="Aircraft">
      <p className="hint">
        The aircraft and flight decks are made from models of the FlightGear community, by Josh Davidson, Jonathan
        Redpath, Franck VMD, Gijs de Rooy, Ampere K. Hardraade, John Williams, Juuso Tapaninen, N. Muraleedharan,
        Paolo Amoroso and many others. They are free under the GNU General Public License, version 2 (the 767: version
        3), and so are these files.
      </p>
      <Document title="All authors, sources and changes" file="AIRCRAFT.md" />
      <Document title="GNU General Public License, version 2" file="GPL-2.0.txt" />
      <Document title="GNU General Public License, version 3" file="GPL-3.0.txt" />
    </Group>
    </>
  );
}

/** A text that comes with the app, read when it is opened. */
function Document({ title, file }: { title: string; file: string }) {
  const [text, setText] = useState('');
  const read = async () => {
    if (!text) setText(await (await fetch(`/licenses/${file}`)).text());
  };
  return (
    <details className="document" onToggle={() => void read()}>
      <summary>{title}</summary>
      <pre tabIndex={0}>{text}</pre>
    </details>
  );
}

function OnlineMaps() {
  const { online } = usePreferences();
  return (
    <Group title="Up close">
      <Setting
        label="Online maps"
        hint="Photos, terrain, buildings and names for Explore Earth and the view in flight. The map services see your IP address and which places you look at."
      >
        <Switch label="Online maps" checked={online} onChange={(next) => change({ online: next })} />
      </Setting>
      {online && (
        <>
          <Key
            owner="google"
            label="Google key for photo cities"
            hint="From Google Maps Platform, with the Map Tiles API turned on. Google asks for a billing account, and doesn't offer this to new accounts billed in the European Economic Area."
          />
          <Key
            owner="cesium"
            label="Cesium ion token for photo cities"
            hint="From a Cesium ion account of your own. Used if there is no Google key."
          />
        </>
      )}
    </Group>
  );
}

function Key({ owner, label, hint }: { owner: KeyOwner; label: string; hint: string }) {
  const known = useKeys()[owner];
  const [typed, setTyped] = useState('');
  return (
    <Setting label={label} hint={`${hint} Kept in ${KEY_STORE}.`}>
      {known ? (
        <span className="row">
          Saved
          <button type="button" className="button" onClick={() => void saveKey(owner, '')}>
            Remove
          </button>
        </span>
      ) : (
        <form
          className="row key"
          onSubmit={async (event) => {
            event.preventDefault();
            if (typed.trim() && (await saveKey(owner, typed.trim()))) setTyped('');
          }}
        >
          <input
            type="password"
            className="field"
            aria-label={label}
            autoComplete="off"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <button type="submit" className="button" disabled={!typed.trim()}>
            Save
          </button>
        </form>
      )}
    </Setting>
  );
}

const QUALITY = {
  low: '2K imagery. For older or integrated graphics.',
  medium: '4K imagery.',
  high: '8K imagery.',
  ultra: '8K imagery, drawn at the full resolution of your screen.',
};

function Focus() {
  const { dailyGoal, weeklyGoal, notifications, achievements } = usePreferences();
  return (
    <Group title="Focus">
      <Setting label="Daily goal">
        <NumberField
          label="Daily goal"
          unit="min"
          min={5}
          max={1080}
          value={dailyGoal}
          onChange={(value) => change({ dailyGoal: value })}
        />
      </Setting>
      <Setting label="Weekly goal">
        <NumberField
          label="Weekly goal"
          unit="min"
          min={5}
          max={7560}
          value={weeklyGoal}
          onChange={(value) => change({ weeklyGoal: value })}
        />
      </Setting>
      <Setting label="Notifications" hint="When you land, and when a break starts or ends.">
        <Switch
          label="Notifications"
          checked={notifications}
          onChange={(next) => change({ notifications: next })}
        />
      </Setting>
      <Setting label="Achievements" hint="Milestones for the flights you complete.">
        <Switch label="Achievements" checked={achievements} onChange={(next) => change({ achievements: next })} />
      </Setting>
    </Group>
  );
}

function General() {
  const { name, keepInTray } = usePreferences();
  const version = useVersion();
  const [said, setSaid] = useState('');
  return (
    <>
      <Group title="You">
        <Setting label="Name" hint="Only for the greeting on Home.">
          <input
            className="field"
            aria-label="Name"
            maxLength={40}
            value={name}
            onChange={(event) => change({ name: event.target.value })}
          />
        </Setting>
      </Group>
      <Group title="Window">
        <Setting
          label="Keep flying when closed"
          hint="Closing the window during a flight leaves AeroFlow by the clock. Otherwise the flight goes on hold."
        >
          <Switch
            label="Keep flying when closed"
            checked={keepInTray}
            onChange={(next) => change({ keepInTray: next })}
          />
        </Setting>
      </Group>
      <Group title="Data">
        <Setting label="Settings file" hint={said || 'Holds your settings, not your FlightLog.'}>
          <span className="row">
            <button
              type="button"
              className="button"
              onClick={async () => {
                if (await attempt(api.exportPreferences())) setSaid('Settings exported.');
              }}
            >
              Export
            </button>
            <button
              type="button"
              className="button"
              onClick={async () => {
                if (await importPreferences()) setSaid('Settings imported.');
              }}
            >
              Import
            </button>
          </span>
        </Setting>
        <Setting label="Data folder" hint="Everything stays on this computer. Nothing is sent.">
          <button
            type="button"
            className="button"
            onClick={() => void attempt(api.openDataFolder())}
          >
            Open folder
          </button>
        </Setting>
      </Group>
      <p className="hint">AeroFlow {version}</p>
    </>
  );
}
