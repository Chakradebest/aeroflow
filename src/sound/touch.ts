/**
 * What touching AeroFlow sounds like: warm water moving inside a singing bowl. Everything is
 * calculated, so there are no recordings. Adapted from Sorty (MIT, same author).
 *
 * What makes it soothing: nothing starts abruptly, nothing is high or hissing, every sound melts into
 * the same soft room, and all notes come from one open scale, so any order of touches is a melody.
 */
import { current } from '../lib/state';

/** Pressing and moving things. */
export type Touch = 'press' | 'select' | 'pass' | 'on' | 'off' | 'open' | 'flow';
/** What happens to a flight. */
export type Moment = 'board' | 'takeoff' | 'hold' | 'resume' | 'break' | 'landed';

/** G major without its two tense notes, from G3 to E5. */
const SCALE = [196, 220, 246.94, 293.66, 329.63, 392, 440, 493.88, 587.33, 659.26];
const noteAt = (share: number) => SCALE[Math.round(Math.min(Math.max(share, 0), 1) * (SCALE.length - 1))] ?? 293.66;
/** No two touches are quite the same. */
const vary = (value: number, by: number) => value * (1 + (Math.random() * 2 - 1) * by);

export interface Room {
  context: BaseAudioContext;
  /** Everything goes in here. */
  input: GainNode;
}

/** A large, dark, quiet space that every sound fades into. */
export function makeRoom(context: BaseAudioContext, volume: number): Room {
  const input = context.createGain();
  const soft = context.createBiquadFilter();
  const dry = context.createGain();
  const wet = context.createGain();
  const before = context.createDelay(0.1);
  const space = context.createConvolver();
  const limit = context.createDynamicsCompressor();
  input.gain.value = volume;
  soft.type = 'lowpass';
  soft.frequency.value = 1900;
  soft.Q.value = 0.4;
  dry.gain.value = 0.7;
  wet.gain.value = 0.3;
  before.delayTime.value = 0.018;
  // Only for many sounds at once. A single one never reaches it.
  limit.threshold.value = -12;
  limit.knee.value = 18;
  limit.ratio.value = 4;
  limit.attack.value = 0.02;

  const length = Math.round(context.sampleRate * 3);
  const echo = context.createBuffer(2, length, context.sampleRate);
  for (const channel of [0, 1]) {
    const samples = echo.getChannelData(channel);
    let [first, second] = [0, 0];
    for (let i = 0; i < length; i++) {
      const age = i / length;
      // Smoothed twice, and darker as it fades, as in a room full of soft things.
      const keep = 0.8 + 0.16 * age;
      first = first * keep + (Math.random() * 2 - 1) * (1 - keep);
      second = second * keep + first * (1 - keep);
      // It swells for a moment before it fades, so it never sounds like a slap.
      samples[i] = second * Math.exp(-6.2 * age) * (1 - age) * Math.min(1, i / (length * 0.02));
    }
  }
  space.buffer = echo;
  input.connect(soft);
  soft.connect(dry).connect(limit);
  soft.connect(before).connect(space).connect(wet).connect(limit);
  limit.connect(context.destination);
  return { context, input };
}

interface Voice {
  /** Seconds from now. */
  delay?: number;
  /** From -1, left, to 1, right. */
  side?: number;
}

/** Swells in like a breath and dies away evenly. */
function breath({ context, input }: Room, { start, peak, rise, fall, side = 0 }: Voice & Record<'start' | 'peak' | 'rise' | 'fall', number>): AudioNode {
  const level = context.createGain();
  const pan = context.createStereoPanner();
  pan.pan.value = side;
  level.gain.setValueAtTime(0, start);
  level.gain.setTargetAtTime(peak, start, rise / 3);
  level.gain.setTargetAtTime(0, start + rise, fall / 5);
  level.connect(pan).connect(input);
  return level;
}

/** A round drop of water: a low tone that glides a little upward as it closes. */
function drop(room: Room, pitch: number, volume: number, { delay = 0, side = 0 }: Voice = {}) {
  const { context } = room;
  const start = context.currentTime + delay;
  const tone = vary(pitch, 0.02);
  const bubble = context.createOscillator();
  bubble.frequency.setValueAtTime(tone * 0.84, start);
  bubble.frequency.setTargetAtTime(tone * 1.16, start + 0.01, 0.045);
  bubble.connect(breath(room, { start, peak: volume, rise: 0.022, fall: 0.17, side }));
  bubble.start(start);
  bubble.stop(start + 0.4);
}

/** How much higher, how loud, and how long each part of a bowl's tone sings. */
const PARTIALS = [
  [1, 1, 1.5],
  // Almost the same note: the two drift against each other, like slow ripples.
  [1.0035, 0.6, 1.3],
  [2.002, 0.13, 0.8],
  [3.01, 0.022, 0.45],
] as const;

/** A bowl of glass, touched with something soft. */
function bowl(room: Room, pitch: number, volume: number, { delay = 0, side = 0, rise = 0.05 }: Voice & { rise?: number } = {}): void {
  const { context } = room;
  const start = context.currentTime + delay;
  const tone = vary(pitch, 0.0015);
  for (const [higher, loud, long] of PARTIALS) {
    const voice = context.createOscillator();
    voice.frequency.value = tone * higher;
    voice.connect(breath(room, { start, peak: volume * loud, rise, fall: long, side }));
    voice.start(start);
    voice.stop(start + rise + long * 1.6);
  }
}

/** Water running along glass: a handful of drops, each fainter, wandering sideways. */
function trickle(room: Room, note: number, volume: number): void {
  const from = Math.random() < 0.5 ? -1 : 1;
  for (const [index, step] of [0.75, 1, 0.84, 1.12, 1.33].entries())
    drop(room, note * step, volume * (1 - index * 0.16), { delay: index * 0.058 + Math.random() * 0.014, side: from * (0.4 - index * 0.2) });
}

/** Notes one after the other, each a bowl. */
function chime(room: Room, notes: number[], gap: number, volume: number, rise = 0.05): void {
  for (const [index, note] of notes.entries())
    bowl(room, note, volume * (1 - index * 0.06), { delay: index * gap, rise, side: (index / Math.max(notes.length - 1, 1) - 0.5) * 0.6 });
}

/** `at` runs from 0 to 1, such as a place in a list, and sets the pitch. */
export function makeSound(room: Room, what: Touch | Moment, at = 0.5): void {
  const note = noteAt(at);
  switch (what) {
    case 'press':
      return drop(room, note, 0.17);
    case 'pass':
      return drop(room, note, 0.085);
    case 'select':
      drop(room, note, 0.11);
      return bowl(room, note, 0.085, { delay: 0.02 });
    case 'on':
      bowl(room, 293.66, 0.085, { side: -0.15 });
      return bowl(room, 440, 0.075, { delay: 0.1, side: 0.15, rise: 0.07 });
    case 'off':
      bowl(room, 392, 0.075, { side: 0.15 });
      return bowl(room, 293.66, 0.08, { delay: 0.1, side: -0.15, rise: 0.07 });
    case 'open':
      bowl(room, 196, 0.05, { rise: 0.12, side: -0.2 });
      bowl(room, 293.66, 0.045, { delay: 0.04, rise: 0.14 });
      return bowl(room, 493.88, 0.022, { delay: 0.08, rise: 0.16, side: 0.2 });
    case 'flow':
      trickle(room, note, 0.085);
      return bowl(room, note, 0.075, { delay: 0.09, rise: 0.09 });
    // Two notes going down, as a cabin asks for attention.
    case 'board':
      return chime(room, [587.33, 440], 0.34, 0.1);
    // Climbs, and stays up there.
    case 'takeoff':
      trickle(room, 220, 0.07);
      return chime(room, [196, 293.66, 392, 587.33], 0.16, 0.085, 0.12);
    case 'hold':
      return chime(room, [440, 329.63], 0.16, 0.08, 0.08);
    case 'resume':
      return chime(room, [329.63, 440], 0.16, 0.08, 0.08);
    case 'break':
      return chime(room, [493.88, 392, 440], 0.24, 0.085, 0.09);
    // Comes down, touches, and opens up.
    case 'landed':
      chime(room, [587.33, 493.88, 392], 0.2, 0.09, 0.07);
      for (const [index, note] of [196, 293.66, 493.88].entries()) bowl(room, note, 0.07, { delay: 0.72 + index * 0.05, rise: 0.16, side: (index - 1) * 0.3 });
  }
}

let room: Room | undefined;
let last = 0;
/** Faster than this it would be a rattle. */
const GAP = 70;

function play(what: Touch | Moment, at?: number): void {
  const { touchVolume } = current().preferences;
  if (touchVolume === 0) return;
  room ??= makeRoom(new AudioContext(), 1);
  room.input.gain.value = (touchVolume / 100) ** 1.5 * 2.6;
  if (room.context instanceof AudioContext && room.context.state === 'suspended') void room.context.resume();
  makeSound(room, what, at);
}

/** Pressing, sliding and switching, if the user likes to hear that. */
export function playTouch(what: Touch, at?: number): void {
  if (!current().preferences.touchSounds) return;
  const now = performance.now();
  if (now - last < GAP) return;
  last = now;
  play(what, at);
}

/** Boarding, take-off, landing and what lies between, if the user likes to hear that. */
export function playMoment(what: Moment): void {
  if (current().preferences.momentSounds) play(what);
}

let paper: AudioBuffer | undefined;
/** Fibers giving way: a crackle of filtered noise, brighter as the tear goes on. */
export function playRip(share: number): void {
  const { momentSounds, touchVolume } = current().preferences;
  if (!momentSounds || touchVolume === 0) return;
  room ??= makeRoom(new AudioContext(), 1);
  const { context } = room;
  if (context instanceof AudioContext && context.state === 'suspended') void context.resume();
  if (!paper) {
    paper = context.createBuffer(1, Math.round(context.sampleRate * 0.4), context.sampleRate);
    const samples = paper.getChannelData(0);
    let level = 0;
    for (let i = 0; i < samples.length; i++) {
      if (Math.random() < 0.012) level = 0.35 + Math.random() * 0.65;
      level *= 0.9975;
      samples[i] = (Math.random() * 2 - 1) * level;
    }
  }
  const source = context.createBufferSource();
  const band = context.createBiquadFilter();
  const gain = context.createGain();
  const [start, long] = [context.currentTime, 0.05 + share * 0.05];
  source.buffer = paper;
  band.type = 'bandpass';
  band.frequency.value = 1700 + share * 1500;
  band.Q.value = 0.7;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime((touchVolume / 100) ** 1.5 * 0.55, start + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0005, start + long);
  source.connect(band).connect(gain).connect(context.destination);
  source.start(start, Math.random() * 0.28, long);
}

// tools/smoke.mjs measures them.
Object.assign(globalThis, { aeroflowTouch: { makeRoom, makeSound } });
