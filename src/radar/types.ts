/** What every source of live flights is turned into. `undefined` means: not reported. */
export interface Contact {
  /** Address of the transponder. The one thing that is always there. */
  id: string;
  callsign?: string | undefined;
  registration?: string | undefined;
  /** ICAO type code, like B789. */
  type?: string | undefined;
  lat: number;
  lon: number;
  /** In meters. 0 on the ground. */
  altitude?: number | undefined;
  grounded: boolean;
  /** In km/h. */
  speed?: number | undefined;
  /** Direction of travel, in degrees. */
  track?: number | undefined;
  /** In meters per second. */
  climb?: number | undefined;
  squawk?: string | undefined;
  military: boolean;
  /** When it was at this place. Milliseconds since 1970. */
  seenAt: number;
}

export interface Sweep {
  contacts: Contact[];
  /** When the source made it. */
  at: number;
  /** Requests left today, if there is a limit. */
  left?: number | undefined;
}

export interface Route {
  from: { code: string; name: string };
  to: { code: string; name: string };
}

/** Add another source by writing one of these. docs/PROVIDERS.md says what to check first. */
export interface RadarSource {
  id: string;
  label: string;
  /** Invented flights. The screen has to say so. */
  demo: boolean;
  credit: string;
  /** Largest circle that can be asked for, in kilometers. */
  reach: number;
  /** Seconds between two questions. */
  every: number;
  around(lat: number, lon: number, radiusKm: number): Promise<Sweep>;
  find(text: string): Promise<Contact | undefined>;
  route(contact: Contact): Promise<Route | undefined>;
}
