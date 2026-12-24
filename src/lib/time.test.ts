import { expect, test } from 'vitest';
import type { Session } from '../ipc';
import { clock, clockSeconds, duration, elapsedMs, planSeconds, positionAt } from './time';

const T0 = 1_790_000_000_000;
const session: Session = {
  task: '',
  category: '',
  plan: { kind: 'countdown', secs: 1500 },
  startedAt: T0,
  pausedMs: 60_000,
  pausedAt: null,
  interrupted: false,
  lastSeen: T0,
  phases: [{ kind: 'focus', secs: 1500 }],
  totalSecs: 1500,
  flight: null,
};

test('elapsed time leaves out pauses and stops at the end', () => {
  expect(elapsedMs(session, T0 + 120_000)).toBe(60_000);
  expect(elapsedMs({ ...session, pausedAt: T0 + 90_000 }, T0 + 999_000)).toBe(30_000);
  expect(elapsedMs(session, T0 + 9_999_000)).toBe(1_500_000);
  expect(elapsedMs(session, T0 - 5_000)).toBe(0);
});

test('a countdown starts full and only shows zero at the end', () => {
  expect(clockSeconds({ ...session, pausedMs: 0 }, T0 + 1)).toBe(1500);
  expect(clockSeconds({ ...session, pausedMs: 0 }, T0 + 1_499_001)).toBe(1);
  expect(clockSeconds({ ...session, pausedMs: 0 }, T0 + 1_500_000)).toBe(0);
});

test('blocks follow each other', () => {
  const phases = [
    { kind: 'focus', secs: 10 },
    { kind: 'shortBreak', secs: 5 },
  ] as const;
  expect(positionAt([...phases], 9_999)?.index).toBe(0);
  expect(positionAt([...phases], 10_000)).toMatchObject({ index: 1, into: 0 });
  expect(positionAt([], 10_000)).toBeUndefined();
});

test('a pomodoro plan adds up as it does in Rust', () => {
  const plan = { kind: 'pomodoro', focus: 1500, short: 300, long: 900, longEvery: 2, rounds: 4 };
  expect(planSeconds(plan as Session['plan'])).toBe(4 * 1500 + 300 + 900 + 300);
});

test('times read well', () => {
  expect(clock(1500)).toBe('25:00');
  expect(clock(3661)).toBe('1:01:01');
  expect(duration(45 * 60)).toBe('45 min');
  expect(duration(7500)).toBe('2 h 5 min');
});
