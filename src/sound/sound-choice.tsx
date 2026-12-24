import { change, usePreferences } from '../lib/state';
import { OWN_CABIN, PRESETS, SILENT } from './library';

/** Which sound flights have. Also used in flight, where it applies at once. */
export function SoundChoice({ onChange }: { onChange?: () => void }) {
  const { flightSound, soundMixes } = usePreferences();
  const known = flightSound === OWN_CABIN || flightSound === SILENT || [...soundMixes, ...PRESETS].some(({ name }) => name === flightSound);
  return (
    <select
      className="field"
      aria-label="Sound"
      value={known ? flightSound : OWN_CABIN}
      onChange={(event) => {
        change({ flightSound: event.target.value });
        onChange?.();
      }}
    >
      <option value={OWN_CABIN}>Cabin of this aircraft</option>
      <option value={SILENT}>No sound</option>
      {soundMixes.length > 0 && (
        <optgroup label="Your mixes">
          {soundMixes.map(({ name }) => (
            <option key={name}>{name}</option>
          ))}
        </optgroup>
      )}
      <optgroup label="Mixes">
        {PRESETS.map(({ name }) => (
          <option key={name}>{name}</option>
        ))}
      </optgroup>
    </select>
  );
}
