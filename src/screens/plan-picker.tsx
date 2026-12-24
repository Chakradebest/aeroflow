import { NumberField, Segmented } from '../components/controls';
import { Plus, X } from 'lucide-react';
import type { Phase, Plan } from '../ipc';

const POMODORO: Plan = {
  kind: 'pomodoro',
  focus: 1500,
  short: 300,
  long: 900,
  longEvery: 4,
  rounds: 4,
};

const BLOCKS: Phase[] = [
  { kind: 'focus', secs: 3000 },
  { kind: 'shortBreak', secs: 600 },
  { kind: 'focus', secs: 2400 },
];
/** As Plan::check in Rust. */
const MOST_BLOCKS = 24;

/** A Pomodoro as single blocks, to change it further. */
function toBlocks(plan: Extract<Plan, { kind: 'pomodoro' }>): Phase[] {
  return Array.from({ length: plan.rounds }, (_, i): Phase[] => {
    const focus: Phase = { kind: 'focus', secs: plan.focus };
    if (i === plan.rounds - 1) return [focus];
    const long = (i + 1) % plan.longEvery === 0;
    return [focus, { kind: long ? 'longBreak' : 'shortBreak', secs: long ? plan.long : plan.short }];
  }).flat();
}

function Blocks({ blocks, onChange }: { blocks: Phase[]; onChange: (blocks: Phase[]) => void }) {
  const set = (index: number, change: Partial<Phase>) => onChange(blocks.map((one, i) => (i === index ? { ...one, ...change } : one)));
  const last = blocks.at(-1);
  return (
    <ol className="blocks">
      {blocks.map((block, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a block has no name of its own.
        <li key={index}>
          <select className="field" aria-label={`Block ${index + 1}`} value={block.kind} onChange={(event) => set(index, { kind: event.target.value as Phase['kind'] })}>
            <option value="focus">Focus</option>
            <option value="shortBreak">Short break</option>
            <option value="longBreak">Long break</option>
          </select>
          <NumberField label={`Length of block ${index + 1}`} unit="min" min={1} max={300} value={block.secs / 60} onChange={(value) => set(index, { secs: value * 60 })} />
          <button
            type="button"
            className="icon-button"
            aria-label={`Remove block ${index + 1}`}
            // One block of focus has to stay.
            disabled={blocks.filter(({ kind }, i) => kind === 'focus' && i !== index).length === 0}
            onClick={() => onChange(blocks.filter((_, i) => i !== index))}
          >
            <X />
          </button>
        </li>
      ))}
      {blocks.length < MOST_BLOCKS && (
        <li>
          <button type="button" className="link" onClick={() => onChange([...blocks, last?.kind === 'focus' ? { kind: 'shortBreak', secs: 300 } : { kind: 'focus', secs: 1500 }])}>
            <Plus />
            Add a block
          </button>
        </li>
      )}
    </ol>
  );
}

const MINUTES = [25, 50, 90];

type Choice = '25' | '50' | '90' | 'length' | 'pomodoro' | 'custom' | 'open';

const OPTIONS: { value: Choice; label: string }[] = [
  { value: '25', label: '25 min' },
  { value: '50', label: '50 min' },
  { value: '90', label: '90 min' },
  { value: 'length', label: 'Custom' },
  { value: 'pomodoro', label: 'Pomodoro' },
  { value: 'custom', label: 'Blocks' },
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
        : 'length';
  const choose = (next: Choice) => {
    if (next === 'open') onChange({ kind: 'open' });
    else if (next === 'pomodoro') onChange(POMODORO);
    else if (next === 'custom') onChange({ kind: 'custom', blocks: plan.kind === 'pomodoro' ? toBlocks(plan) : BLOCKS });
    else onChange({ kind: 'countdown', secs: (next === 'length' ? 40 : Number(next)) * 60 });
  };
  return (
    <div className="plan-picker">
      <Segmented label="Length" options={withOpen ? OPTIONS : OPTIONS.filter(({ value }) => value !== 'open')} value={choice} onChange={choose} />
      <div className="plan-details">
        {plan.kind === 'custom' && <Blocks blocks={plan.blocks} onChange={(blocks) => onChange({ kind: 'custom', blocks })} />}
        {choice === 'length' && (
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
