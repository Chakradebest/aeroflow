/** Everything the interface can ask of the Rust side. Mirrors src-tauri/src/commands.rs. */
import type { PaletteName } from './theme/palettes';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

export type Plan =
  | { kind: 'countdown'; secs: number }
  | { kind: 'open' }
  | {
      kind: 'pomodoro';
      focus: number;
      short: number;
      long: number;
      longEvery: number;
      rounds: number;
    }
  | { kind: 'custom'; blocks: Phase[] };

export interface Phase {
  kind: 'focus' | 'shortBreak' | 'longBreak';
  secs: number;
}

/** An airport as a flight keeps it. */
export interface Place {
  code: string;
  city: string;
  name: string;
  lat: number;
  lon: number;
}

export type Cabin = 'first' | 'business' | 'premium' | 'economy';
export type SeatWish = 'window' | 'middle' | 'aisle';

export interface Flight {
  number: string;
  airline: string;
  airlineName: string;
  aircraft: string;
  from: Place;
  to: Place;
  cabin: Cabin;
  seat: SeatWish;
  /** Like "23A". Missing on flights from before there were seat maps. */
  seatNumber?: string | null;
  /** "cabin", "silent", or the name of a mix. */
  sound?: string | null;
  /** The destination is a surprise until landing. */
  mystery?: boolean;
}

export interface Session {
  task: string;
  category: string;
  plan: Plan;
  startedAt: number;
  pausedMs: number;
  pausedAt: number | null;
  interrupted: boolean;
  lastSeen: number;
  phases: Phase[];
  totalSecs: number | null;
  flight: Flight | null;
}

export interface Finished {
  task: string;
  focusSecs: number;
  startedAt: number;
  endedAt: number;
  plan: Plan;
  outcome: 'completed' | 'endedEarly';
  flight: Flight | null;
  flownKm: number | null;
}

export interface LogEntry {
  id: number;
  startedAt: number;
  endedAt: number;
  focusSecs: number;
  outcome: 'completed' | 'endedEarly';
  task: string;
  category: string;
  flight: Flight | null;
  flownKm: number | null;
}

export interface Summary {
  stats: {
    todaySecs: number;
    weekSecs: number[];
    streak: number;
    totalSecs: number;
    sessions: number;
    longestSecs: number;
  };
  recent: LogEntry[];
}

/** A session that starts by itself. */
export interface Departure {
  /** 0 until it is saved. */
  id: number;
  at: number;
  /** 0 for Monday to 6 for Sunday. Empty: only once. */
  days: number[];
  task: string;
  category: string;
  plan: Plan;
  flight: Flight | null;
  missed: boolean;
}

export type ThemeName =
  | 'darkGlass'
  | 'lightGlass'
  | 'midnightAviation'
  | 'deepOcean'
  | 'arctic'
  | 'sunset'
  | PaletteName
  | 'custom';

/** How the pictures of the Earth are colored. */
export type Tone = 'vivid' | 'natural' | 'mono' | 'midnight' | 'vintage';

export interface Preferences {
  name: string;
  theme: ThemeName;
  accent: string;
  customBackground: string;
  customLight: boolean;
  surface: 'liquid' | 'frosted' | 'solid';
  transparency: number;
  blur: number;
  refraction: number;
  /** Where the light on the rims comes from, in degrees. */
  glassAngle: number;
  glassLight: number;
  glassDepth: number;
  glassDispersion: number;
  glassSplay: number;
  scale: number;
  motion: 'system' | 'full' | 'reduced';
  motionAmount: number;
  earthQuality: 'low' | 'medium' | 'high' | 'ultra';
  earthTurns: boolean;
  earthClouds: boolean;
  frameRate: number;
  sidebarOpen: boolean;
  dailyGoal: number;
  weeklyGoal: number;
  quickPlan: Plan;
  notifications: boolean;
  keepInTray: boolean;
  /** Maps from the internet. Off until the user turns it on. */
  online: boolean;
  soundVolume: number;
  /** Seconds. */
  soundFade: number;
  soundMix: Record<string, number>;
  soundMixes: { name: string; sounds: Record<string, number> }[];
  /** What a new flight sounds like: "cabin", "silent", or the name of a mix. */
  flightSound: string;
  soundPauses: boolean;
  /** "AMS-JFK" */
  favoriteRoutes: string[];
  /** "787-9" */
  favoriteAircraft: string[];
  achievements: boolean;
  /** Percent of what `earthQuality` gives. */
  renderScale: number;
  shadows: boolean;
  smoothEdges: boolean;
  /** Water and glass, when something is pressed or moved. */
  touchSounds: boolean;
  /** Chimes at take-off, landing and breaks. */
  momentSounds: boolean;
  touchVolume: number;
  /** Paper flies when a flight lands. */
  playful: boolean;
  /** Lines of the cabin crew, and the card with rules at the start. */
  crew: boolean;
  /** What the flat map looks like, and the Earth in the background. */
  mapMode: 'satellite' | 'map' | 'terrain' | 'minimal' | 'night';
  mapColor: Tone;
  /** The time of day outside in flight. */
  daytime: 'live' | 'morning' | 'day' | 'sunset' | 'night';
  earthColor: Tone;
  mapNames: boolean;
  mapBorders: boolean;
  mapRoads: boolean;
  /** One of src/theme/icons.ts. */
  icon: string;
}

export type KeyOwner = 'google' | 'cesium';
/** Whether there is a key. The keys themselves never come back from Rust. */
export type Keys = Record<KeyOwner, boolean>;

export const api = {
  boot: () => invoke<{ preferences: Preferences; session: Session | null; version: string }>('boot'),
  savePreferences: (preferences: Preferences) =>
    invoke<Preferences>('preferences_save', { preferences }),
  exportPreferences: () => invoke<boolean>('preferences_export'),
  importPreferences: () => invoke<Preferences | null>('preferences_import'),
  start: (task: string, category: string, plan: Plan, flight: Flight | null = null) =>
    invoke<Session | null>('session_start', { task, category, plan, flight }),
  pause: () => invoke<Session | null>('session_pause'),
  resume: (countAway = false) => invoke<Session | null>('session_resume', { countAway }),
  restart: () => invoke<Session | null>('session_restart'),
  end: () => invoke<Finished | null>('session_end'),
  summary: () => invoke<Summary>('summary'),
  log: () => invoke<LogEntry[]>('log_all'),
  deleteEntry: (id: number) => invoke<void>('log_delete', { id }),
  exportLog: (table: boolean) => invoke<boolean>('log_export', { table }),
  departures: () => invoke<Departure[]>('departures'),
  saveDeparture: (departure: Departure) => invoke<Departure[]>('departure_save', { departure }),
  deleteDeparture: (id: number) => invoke<Departure[]>('departure_delete', { id }),
  onDepartures: (then: () => void) => listen('departures', then),
  showPanel: () => invoke<void>('panel_show'),
  showMain: () => invoke<void>('main_show'),
  keys: () => invoke<Keys>('keys'),
  setKey: (owner: KeyOwner, key: string) => invoke<Keys>('key_set', { owner, key }),
  openDataFolder: () => invoke<void>('open_data_folder'),
  onSession: (then: (session: Session | null) => void) =>
    listen<Session | null>('session', ({ payload }) => then(payload)),
  onLanded: (then: (done: Finished) => void) =>
    listen<Finished>('landed', ({ payload }) => then(payload)),
};
