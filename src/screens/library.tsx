import { type PointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Hangar } from '../aircraft/hangar';
import { iconOf } from '../aircraft/models';
import { Setting } from '../components/controls';
import { AIRCRAFT, type Aircraft, fullName } from '../data/aircraft';
import { AIRLINES } from '../data/airlines';
import { cabinName, edit } from '../flight/draft';
import { Glass } from '../glass/glass';
import { current, open, setDraft } from '../lib/state';

const km = (value: number) => `${value.toLocaleString()} km`;

export function LibraryScreen() {
  const draft = current().draft;
  const [id, setId] = useState(draft.aircraft);
  const [airline, setAirline] = useState(draft.airline);
  const [problem, setProblem] = useState('');
  const aircraft = AIRCRAFT.find((one) => one.id === id) as Aircraft;
  const flyers = useMemo(
    () => AIRLINES.filter(({ fleet }) => fleet.some((entry) => entry.aircraft === id)),
    [id],
  );
  // Someone who flies it, if the chosen airline doesn't.
  const wearing = flyers.some(({ code }) => code === airline) ? airline : (flyers[0]?.code ?? '');
  const entry = flyers.find(({ code }) => code === wearing)?.fleet.find((one) => one.aircraft === id);

  const canvas = useRef<HTMLCanvasElement>(null);
  const hangar = useRef<Hangar>(undefined);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let made: Hangar;
    try {
      made = new Hangar(element, document.documentElement.dataset.still !== 'true');
    } catch (error) {
      console.error(error);
      setProblem("Models can't be drawn on this computer.");
      return;
    }
    hangar.current = made;
    const watch = new ResizeObserver(() => made.resize(element.clientWidth, element.clientHeight));
    watch.observe(element);
    return () => {
      watch.disconnect();
      made.dispose();
    };
  }, []);
  useEffect(() => {
    hangar.current?.show(fullName(aircraft), wearing).then(
      () => setProblem(''),
      (error) => setProblem(String(error)),
    );
  }, [aircraft, wearing]);

  const drag = (event: PointerEvent) => {
    if (event.buttons === 1) hangar.current?.drag(event.movementX, event.movementY);
  };
  return (
    <div className="library">
      <canvas
        ref={canvas}
        className="hangar"
        aria-label={`Model of the ${fullName(aircraft)}`}
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={drag}
        onWheel={(event) => hangar.current?.zoomBy(event.deltaY > 0 ? 1.1 : 1 / 1.1)}
      />
      <Glass className="library-list">
        <h1>Aircraft library</h1>
        <div className="scroll" role="radiogroup" aria-label="Aircraft">
          {AIRCRAFT.map((one) => (
            <label key={one.id}>
              <input type="radio" name="aircraft" checked={one.id === id} onChange={() => setId(one.id)} />
              <span>
                <img src={iconOf(fullName(one))} alt="" loading="lazy" />
                {fullName(one)}
              </span>
            </label>
          ))}
        </div>
      </Glass>
      <Glass className="library-facts">
        <h2>{fullName(aircraft)}</h2>
        <p className="hint">
          {aircraft.rangeKm ? `Range ${km(aircraft.rangeKm)}` : 'Range not found in our sources'}
          {aircraft.cruiseKmh && `, cruises at about ${aircraft.cruiseKmh} km/h`}
        </p>
        <Setting label="Colors">
          <select className="field" aria-label="Colors" value={wearing} onChange={(event) => setAirline(event.target.value)}>
            {flyers.map(({ code, name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </Setting>
        <p className="hint">
          Cabins: {entry?.cabins.map((cabin) => cabinName(wearing, cabin)).join(', ')}
          {entry?.leaving && '. Leaving this fleet'}
        </p>
        {problem && <p className="warning">{problem}</p>}
        <button
          type="button"
          className="button primary"
          onClick={() => {
            setDraft(edit(current().draft, { airline: wearing, aircraft: id }));
            open('create');
          }}
        >
          Fly this aircraft
        </button>
        <p className="hint">
          The shape comes from open FlightGear models, checked against the maker's drawings. The colors follow
          photographs. Names and emblems are trademarks of the airlines, which have no connection to AeroFlow. Credits are in Settings.
        </p>
      </Glass>
    </div>
  );
}
