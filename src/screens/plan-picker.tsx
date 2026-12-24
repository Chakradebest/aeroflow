import { NumberField, Segmented } from '../components/controls';
import type { Plan } from '../ipc';

const POMODORO: Plan = {
  kind: 'pomodoro',
  focus: 1500,
  short: 300,
  long: 900,
  longEvery: 4,
  rounds: 4,
};

const MINUTES = [25, 50, 90];

type Choice = '25' | '50' | '90' | 'custom' | 'pomodoro' | 'open';

const OPTIONS: { value: Choice; label: string }[] = [
  { value: '25', label: '25 min' },
  { value: '50', label: '50 min' },
  { value: '90', label: '90 min' },
  { value: 'custom', label: 'Custom' },
  { value: 'pomodoro', label: 'Pomodoro' },
  { value: 'open', label: 'Open' },
];

export function PlanPicker({
  plan,
  withOpen = true,
  onChange,
}: {
  plan: Plan;
  /** A flight with a destination needs an end. */
  withOpen?: boolean;
  onChange: (plan: Plan) => void;
}) {
  const minutes = plan.kind === 'countdown' ? plan.secs / 60 : 0;
  const choice: Choice =
    plan.kind !== 'countdown'
      ? plan.kind
      : MINUTES.includes(minutes)
        ? (String(minutes) as Choice)
        : 'custom';
  const choose = (next: Choice) => {
    if (next === 'open') onChange({ kind: 'open' });
    else if (next === 'pomodoro') onChange(POMODORO);
    else onChange({ kind: 'countdown', secs: (next === 'custom' ? 40 : Number(next)) * 60 });
  };
  return (
    <div className="plan-picker">
      <Segmented label="Length" options={withOpen ? OPTIONS : OPTIONS.filter(({ value }) => value !== 'open')} value={choice} onChange={choose} />
      <div className="plan-details">
        {choice === 'custom' && (
          <NumberField
            label="Length"
            unit="min"
            min={1}
            max={1080}
            value={minutes}
            onChange={(value) => onChange({ kind: 'countdown', secs: value * 60 })}
          />
        )}
        {plan.kind === 'pomodoro' && (
          <>
            {(
              [
                ['Focus', 'focus', 180],
                ['Break', 'short', 60],
                ['Long break', 'long', 120],
              ] as const
            ).map(([label, key, max]) => (
              <span key={key} className="plan-part">
                {label}
                <NumberField
                  label={label}
                  unit="min"
                  min={1}
                  max={max}
                  value={plan[key] / 60}
                  onChange={(value) => onChange({ ...plan, [key]: value * 60 })}
                />
              </span>
            ))}
            <NumberField
              label="Length"
              unit="rounds"
              min={1}
              max={12}
              value={plan.rounds}
              onChange={(rounds) => onChange({ ...plan, rounds })}
            />
          </>
        )}
      </div>
    </div>
  );
}
