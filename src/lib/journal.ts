/**
 * What goes wrong in the interface is written to AeroFlow's own log file, next to the messages of the Rust
 * side. The file stays on this computer. It is what a bug report needs.
 */
import { invoke } from '@tauri-apps/api/core';

/** One broken frame can repeat sixty times a second. */
const MOST = 60;
let written = 0;

export function note(level: 'info' | 'warn' | 'error', text: string) {
  if (written++ >= MOST) return;
  void invoke('note', { level, text: text.slice(0, 1500) }).catch(() => {});
}

const say = (part: unknown) => (part instanceof Error ? (part.stack ?? String(part)) : typeof part === 'string' ? part : (JSON.stringify(part) ?? String(part)));

export function keepJournal() {
  for (const level of ['warn', 'error'] as const) {
    const usual = console[level].bind(console);
    console[level] = (...parts: unknown[]) => {
      usual(...parts);
      try {
        note(level, parts.map(say).join(' '));
      } catch {
        // Something that can't be written down. It is still in the console.
      }
    };
  }
  addEventListener('error', ({ message, filename, lineno }) => note('error', `${message} (${filename}:${lineno})`));
  addEventListener('unhandledrejection', ({ reason }) => note('error', `Unhandled: ${say(reason)}`));
}
