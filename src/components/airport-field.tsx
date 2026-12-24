import { useEffect, useId, useState } from 'react';
import { type Airport, loadAirports, searchAirports } from '../data/airports';
import type { Place } from '../ipc';

export const toPlace = ({ code, city, name, lat, lon }: Airport): Place => ({
  code,
  city,
  name,
  lat,
  lon,
});

/** Finds an airport by name, city or code. Works with the arrow keys and a screen reader. */
export function AirportField({
  label,
  value,
  icon,
  onChange,
}: {
  label: string;
  value: Place | null;
  icon?: React.ReactNode;
  onChange: (place: Place) => void;
}) {
  const id = useId();
  const [airports, setAirports] = useState<Airport[]>([]);
  /** What is being typed. `null` while the chosen airport is shown. */
  const [typed, setTyped] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  useEffect(() => void loadAirports().then(setAirports), []);

  const found = typed === null ? [] : searchAirports(airports, typed, 6);
  const searching = typed !== null && typed.trim() !== '';
  const choose = (airport: Airport | undefined) => {
    if (!airport) return;
    onChange(toPlace(airport));
    setTyped(null);
  };
  return (
    <div className="airport">
      <label htmlFor={id}>{label}</label>
      <div className="airport-box">
        {icon}
        {typed === null && value && <b className="airport-code">{value.code}</b>}
        <input
          id={id}
          role="combobox"
          autoComplete="off"
          spellCheck={false}
          aria-expanded={searching}
          aria-controls={`${id}-list`}
          aria-activedescendant={found[at] && `${id}-${at}`}
          placeholder="City, airport or code"
          value={typed ?? value?.city ?? ''}
          onFocus={(event) => event.target.select()}
          onChange={(event) => {
            setTyped(event.target.value);
            setAt(0);
          }}
          onBlur={() => setTyped(null)}
          onKeyDown={(event) => {
            const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
            if (step && found.length > 0) setAt((at + step + found.length) % found.length);
            else if (event.key === 'Enter' && found[at]) choose(found[at]);
            else if (event.key === 'Escape' && typed !== null) setTyped(null);
            else return;
            event.preventDefault();
          }}
        />
      </div>
      {searching && (
        <ul id={`${id}-list`} role="listbox" aria-label={label} className="airport-list">
          {found.map((airport, index) => (
            <li
              key={airport.code}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === at}
              // Before the field loses the focus, which would close the list.
              onMouseDown={(event) => {
                event.preventDefault();
                choose(airport);
              }}
              onMouseMove={() => setAt(index)}
            >
              <b className="airport-code">{airport.code}</b>
              <span>
                {airport.city}, {airport.country}
                <small>{airport.name}</small>
              </span>
            </li>
          ))}
          {found.length === 0 && <li className="hint">No airport with scheduled flights matches.</li>}
        </ul>
      )}
    </div>
  );
}
