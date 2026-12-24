import { type ReactNode, useEffect, useId, useRef } from 'react';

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
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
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

export function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <input
      type="checkbox"
      role="switch"
      className="switch"
      aria-label={label}
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
    />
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
  return (
    <div className="slider">
      <input
        type="range"
        aria-label={label}
        aria-valuetext={`${value}${unit}`}
        {...{ min, max, step, value, disabled }}
        style={{ '--at': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties}
        onChange={(event) => onChange(event.target.valueAsNumber)}
      />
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
