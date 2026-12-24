import { type PointerEvent, type ReactNode, useEffect, useId, useRef } from 'react';
import { Flow } from '../glass/flow';
import { Drop } from '../glass/glass';
import { playTouch } from '../sound/touch';

export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <Flow axis="x" selected={String(value)} className="segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <label key={option.value} data-flow={option.value === value ? 'on' : 'off'}>
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </Flow>
  );
}

/** A labelled line in Settings. The control comes in as children. */
export function Setting({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="setting">
      <div>
        <div className="setting-label">{label}</div>
        {hint && <div className="hint">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

/**
 * The knob is solid at rest. Held, it grows past its track and turns into a clear lens. It can be
 * dragged as well as clicked, and works by keyboard like any checkbox.
 */
export function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const track = useRef<HTMLSpanElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; at: number; most: number; dragged: boolean } | undefined>(undefined);
  /** A drag already decided. The click that follows it must not decide again. */
  const decided = useRef(false);
  const turn = (on: boolean) => {
    playTouch(on ? 'on' : 'off');
    onChange(on);
  };
  const letGo = (cancelled: boolean) => {
    const { current: held } = press;
    press.current = undefined;
    if (!held || !knob.current || !track.current) return;
    knob.current.dataset.lifted = 'false';
    track.current.style.removeProperty('--place');
    if (!held.dragged) return;
    decided.current = true;
    setTimeout(() => {
      decided.current = false;
    });
    const on = cancelled ? checked : held.at > held.most / 2;
    if (on !== checked) turn(on);
  };
  return (
    <span ref={track} className="switch" data-on={checked}>
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={checked}
        onChange={(event) => !decided.current && turn(event.target.checked)}
        onPointerDown={(event: PointerEvent<HTMLInputElement>) => {
          if (event.button !== 0 || !knob.current || !track.current) return;
          const most = track.current.clientWidth - knob.current.offsetWidth - 2 * knob.current.offsetLeft;
          press.current = { x: event.clientX, at: checked ? most : 0, most, dragged: false };
          event.currentTarget.setPointerCapture(event.pointerId);
          knob.current.dataset.lifted = 'true';
        }}
        onPointerMove={(event) => {
          const { current: held } = press;
          if (!held) return;
          const by = event.clientX - held.x;
          if (!held.dragged && Math.abs(by) < 4) return;
          held.dragged = true;
          held.at = Math.min(Math.max((checked ? held.most : 0) + by, 0), held.most);
          track.current?.style.setProperty('--place', `${held.at}px`);
        }}
        onPointerUp={() => letGo(false)}
        onPointerCancel={() => letGo(true)}
      />
      <Drop ref={knob} className="knob" data-lifted="false" />
    </span>
  );
}

export function Slider({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  unit = '%',
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const knob = useRef<HTMLDivElement>(null);
  const lift = (on: boolean) => {
    if (knob.current) knob.current.dataset.lifted = String(on);
  };
  const share = (value - min) / (max - min);
  return (
    <div className="slider">
      <span className="slider-track" data-disabled={disabled} style={{ '--share': share } as React.CSSProperties}>
        <input
          type="range"
          aria-label={label}
          aria-valuetext={`${value}${unit}`}
          {...{ min, max, step, value, disabled }}
          onChange={(event) => {
            const next = event.target.valueAsNumber;
            const place = (next - min) / (max - min);
            // A drop for every twentieth, not for every step.
            if (Math.round(place * 20) !== Math.round(share * 20)) playTouch('pass', place);
            onChange(next);
          }}
          onPointerDown={() => lift(true)}
          onPointerUp={() => lift(false)}
          onPointerCancel={() => lift(false)}
          onLostPointerCapture={() => lift(false)}
          onBlur={() => lift(false)}
        />
        <Drop ref={knob} className="knob" data-lifted="false" />
      </span>
      <output>
        {value}
        {unit}
      </output>
    </div>
  );
}

/** A whole number with limits, applied when the user leaves the field. */
export function NumberField({
  label,
  value,
  min,
  max,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  onChange: (value: number) => void;
}) {
  const apply = (input: HTMLInputElement) => {
    const given = Math.round(input.valueAsNumber);
    const next = Number.isFinite(given) ? Math.max(min, Math.min(max, given)) : value;
    input.value = String(next);
    if (next !== value) onChange(next);
  };
  return (
    <span className="number">
      <input
        key={value}
        type="number"
        className="field"
        aria-label={`${label}, in ${unit}`}
        defaultValue={value}
        {...{ min, max }}
        onBlur={(event) => apply(event.currentTarget)}
        onKeyDown={(event) => event.key === 'Enter' && apply(event.currentTarget)}
      />
      {unit}
    </span>
  );
}

/** Asks before something that can't be undone. The safe choice has the focus. */
export function Confirm({
  title,
  body,
  action,
  cancel = 'Keep flying',
  onConfirm,
  onCancel,
}: {
  title: string;
  body: string;
  action: string;
  cancel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="dialog-title" onClose={onCancel}>
      <h2 id="dialog-title">{title}</h2>
      <p>{body}</p>
      <div className="row end">
        <button type="button" className="button" onClick={() => dialog.current?.close()}>
          {cancel}
        </button>
        <button type="button" className="button primary" onClick={onConfirm}>
          {action}
        </button>
      </div>
    </dialog>
  );
}
