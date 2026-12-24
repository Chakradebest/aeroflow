/**
 * Every sound in AeroFlow is calculated here. Nothing is recorded, so nothing is claimed to be: an "A350" is
 * a guess at what matters in its cabin (air along the hull, the engines' tone, the ventilation), not an A350.
 *
 * Each function fills a stereo loop that joins its own beginning.
 */

export type Stereo = [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>];

/** The same sound every time, so a loop can be tested. */
function dice(seed: number) {
  let state = (seed * 2654435761) >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

type Source = () => number;
const white = (seed: number): Source => {
  const roll = dice(seed);
  return () => roll() * 2 - 1;
};

/** Equal power in every octave. Paul Kellet's filter. */
function pink(seed: number): Source {
  const next = white(seed);
  let [a, b, c, d, e, f, g] = [0, 0, 0, 0, 0, 0, 0];
  return () => {
    const w = next();
    a = 0.99886 * a + w * 0.0555179;
    b = 0.99332 * b + w * 0.0750759;
    c = 0.969 * c + w * 0.153852;
    d = 0.8665 * d + w * 0.3104856;
    e = 0.55 * e + w * 0.5329522;
    f = -0.7616 * f - w * 0.016898;
    const out = a + b + c + d + e + f + g + w * 0.5362;
    g = w * 0.115926;
    return out * 0.16;
  };
}

/** Twice as steep as pink. */
function brown(seed: number): Source {
  const next = white(seed);
  let level = 0;
  return () => {
    level = level * 0.9985 + next() * 0.045;
    return level;
  };
}

/** A filter whose frequency may move while it runs. */
function filter(rate: number) {
  let [one, two] = [0, 0];
  return (input: number, hertz: number, q = 0.7) => {
    const g = Math.tan((Math.PI * Math.min(hertz, rate * 0.45)) / rate);
    const k = 1 / q;
    const a = 1 / (1 + g * (g + k));
    const three = input - two;
    const band = a * one + g * a * three;
    const low = two + g * band;
    one = 2 * band - one;
    two = 2 * low - two;
    return { low, band, high: input - k * band - low };
  };
}

const TAU = Math.PI * 2;

/** Slow, uneven movement between 0 and 1 that is back where it began at the end of the loop. */
function sway(seed: number, count: number, cycles = [2, 3, 5]) {
  const roll = dice(seed + 77);
  const parts = cycles.map((n) => ({ n, phase: roll() * TAU, much: 0.6 + roll() * 0.4 }));
  const total = parts.reduce((sum, { much }) => sum + much, 0);
  return (i: number) => 0.5 + (parts.reduce((sum, { n, phase, much }) => sum + Math.sin((i / count) * n * TAU + phase) * much, 0) / total) * 0.5;
}

/** A steady sound for one ear, whose end is faded over its beginning. */
function steady(rate: number, count: number, make: () => (i: number) => number): Float32Array<ArrayBuffer> {
  const extra = Math.floor(rate * 1.5);
  const next = make();
  const all = new Float32Array(count + extra);
  // Filters need a moment to settle.
  for (let i = 0; i < 4000; i++) next(0);
  for (let i = 0; i < all.length; i++) all[i] = next(i);
  const out = all.slice(0, count);
  for (let i = 0; i < extra; i++) {
    const t = i / extra;
    out[i] = (all[i] as number) * Math.sqrt(t) + (all[count + i] as number) * Math.sqrt(1 - t);
  }
  return out;
}

const both = (rate: number, count: number, make: (ear: number) => (i: number) => number): Stereo => [
  steady(rate, count, () => make(0)),
  steady(rate, count, () => make(1)),
];

/** Adds a short sound at a moment, running over the end into the beginning. */
function strike(out: Stereo, at: number, long: number, side: number, wave: (i: number) => number) {
  const count = out[0].length;
  const [left, right] = [Math.cos((side + 1) * (Math.PI / 4)), Math.sin((side + 1) * (Math.PI / 4))];
  for (let i = 0; i < long; i++) {
    const value = wave(i);
    const k = (at + i) % count;
    out[0][k] = (out[0][k] as number) + value * left;
    out[1][k] = (out[1][k] as number) + value * right;
  }
}

/** To the same loudness for every sound, and never clipped. */
function level(out: Stereo, loud = 0.11): Stereo {
  let sum = 0;
  let peak = 0;
  for (const ear of out)
    for (const value of ear) {
      sum += value * value;
      peak = Math.max(peak, Math.abs(value));
    }
  const now = Math.sqrt(sum / (out[0].length * 2));
  const gain = Math.min(loud / Math.max(1e-9, now), 0.92 / Math.max(1e-9, peak));
  for (const ear of out) for (let i = 0; i < ear.length; i++) ear[i] = (ear[i] as number) * gain;
  return out;
}

const NATURE: Record<string, { seconds: number; rate?: number; make: (rate: number, count: number) => Stereo }> = {
  white: { seconds: 14, make: (rate, count) => both(rate, count, (ear) => white(11 + ear)) },
  pink: { seconds: 18, make: (rate, count) => both(rate, count, (ear) => pink(21 + ear)) },
  brown: { seconds: 24, make: (rate, count) => both(rate, count, (ear) => brown(31 + ear)) },

  rain: {
    seconds: 30,
    make: (rate, count) => {
      const gust = sway(41, count);
      const out = both(rate, count, (ear) => {
        const [noise, high, low] = [pink(42 + ear), filter(rate), filter(rate)];
        return (i) => low(high(noise(), 700).high, 7200 + gust(i) * 2500).low * (0.55 + gust(i) * 0.25);
      });
      const roll = dice(44);
      // Drops: a tick, and sometimes a small round "plop".
      for (let n = 0; n < count / rate / 0.0042; n++) {
        const tone = 1800 + roll() * 5200;
        const loud = 0.02 + roll() ** 5 * 0.3;
        const long = Math.floor(rate * (0.002 + roll() * 0.006));
        strike(out, Math.floor(roll() * count), long * 5, roll() * 1.8 - 0.9, (i) => Math.sin((i / rate) * tone * TAU) * Math.exp(-i / long) * loud);
      }
      return level(out);
    },
  },

  thunder: {
    seconds: 84,
    rate: 24_000,
    make: (rate, count) => {
      const gust = sway(51, count, [3, 5, 8]);
      const out = both(rate, count, (ear) => {
        const [noise, high, low] = [pink(52 + ear), filter(rate), filter(rate)];
        return (i) => low(high(noise(), 600).high, 5200).low * (0.2 + gust(i) * 0.14);
      });
      const roll = dice(54);
      // Every rumble arrives in rolls, from bright to dull, further away each time or closer.
      [0.05, 0.31, 0.48, 0.79].forEach((at, n) => {
        const close = [0.9, 0.35, 0.6, 0.2][n] ?? 0.5;
        const long = Math.floor(rate * (8 + roll() * 5));
        const rolls = Array.from({ length: 7 }, (_, i) => ({ at: (i * i * 0.021 + roll() * 0.05) * long, much: 0.4 + roll() * 0.6 }));
        for (const ear of [-0.6, 0.6]) {
          const [noise, low, lower] = [brown(60 + n * 3 + ear), filter(rate), filter(rate)];
          strike(out, Math.floor(at * count), long, ear, (i) => {
            const t = i / long;
            let loud = 0;
            for (const one of rolls) if (i > one.at) loud += one.much * Math.exp(-(i - one.at) / (rate * 1.5)) * (1 - Math.exp(-(i - one.at) / (rate * 0.05)));
            const hertz = 60 + close * 900 * Math.exp(-t * 7) + 90 * (1 - t);
            return lower(low(noise(), hertz).low, 26).high * loud * (0.5 + close) * 1.7 * Math.min(1, (1 - t) * 4);
          });
        }
      });
      return level(out, 0.1);
    },
  },

  ocean: {
    seconds: 54,
    rate: 32_000,
    make: (rate, count) => {
      const roll = dice(71);
      const waves = Array.from({ length: 6 }, (_, n) => ({ at: ((n + 0.15 + roll() * 0.4) / 6) * count, much: 0.6 + roll() * 0.5, side: roll() * 1.2 - 0.6 }));
      const out = both(rate, count, (ear) => {
        const [noise, low] = [brown(72 + ear), filter(rate)];
        return () => low(noise(), 260).low * 0.34;
      });
      for (const { at, much, side } of waves)
        for (const ear of [-0.75, 0.75]) {
          const [noise, low, high] = [pink(80 + Math.round(at) + ear), filter(rate), filter(rate)];
          const long = Math.floor(rate * 11);
          strike(out, Math.floor(at), long, Math.max(-1, Math.min(1, ear + side * 0.4)), (i) => {
            const t = i / long;
            // It builds, breaks, and runs back over the sand.
            const loud = t < 0.36 ? (t / 0.36) ** 2.2 : Math.exp(-(t - 0.36) * 4.6) * Math.min(1, (1 - t) * 6);
            const hertz = t < 0.36 ? 300 + 2600 * (t / 0.36) ** 2 : 900 + 4600 * Math.exp(-(t - 0.36) * 2.2);
            return high(low(noise(), hertz).low, 90).high * loud * much;
          });
        }
      return level(out);
    },
  },

  wind: {
    seconds: 45,
    rate: 32_000,
    make: (rate, count) => {
      const [force, tone] = [sway(91, count, [1, 3, 4, 7]), sway(92, count, [2, 3, 5])];
      return level(
        both(rate, count, (ear) => {
          const [noise, body, whistle] = [pink(93 + ear), filter(rate), filter(rate)];
          return (i) => {
            const n = noise();
            const f = force(i);
            return body(n, 160 + f * 620, 0.9).low * (0.25 + f * f * 0.9) + whistle(n, 380 + tone(i) * 520, 7).band * f * f * 0.16;
          };
        }),
      );
    },
  },

  forest: {
    seconds: 60,
    rate: 32_000,
    make: (rate, count) => {
      const breeze = sway(101, count, [2, 3, 5, 7]);
      const out = both(rate, count, (ear) => {
        const [noise, high, low] = [pink(102 + ear), filter(rate), filter(rate)];
        return (i) => low(high(noise(), 420).high, 2600 + breeze(i) * 1600).low * (0.05 + breeze(i) ** 2 * 0.16);
      });
      const roll = dice(105);
      // A few birds, each with a phrase of its own and a place among the trees.
      for (let bird = 0; bird < 5; bird++) {
        const [base, side, far] = [2300 + roll() * 2300, roll() * 1.8 - 0.9, 0.35 + roll() * 0.65];
        const phrase = Array.from({ length: 3 + Math.floor(roll() * 4) }, () => ({ up: roll() * 0.7 - 0.3, long: 0.05 + roll() * 0.11, rest: 0.05 + roll() * 0.09, trill: roll() < 0.35 ? 22 + roll() * 18 : 0 }));
        for (let song = 0; song < 5; song++) {
          let at = Math.floor(((song + roll() * 0.8) / 5) * count);
          for (const { up, long, rest, trill } of phrase) {
            const all = Math.floor(long * rate);
            let phase = 0;
            strike(out, at, all, side, (i) => {
              const t = i / all;
              phase += (TAU * base * (1 + up * t + (trill ? Math.sin((i / rate) * trill * TAU) * 0.05 : 0))) / rate;
              return (Math.sin(phase) + Math.sin(phase * 2) * 0.12) * Math.sin(Math.PI * t) ** 1.4 * 0.05 * far;
            });
            at += all + Math.floor(rest * rate);
          }
        }
      }
      return level(out, 0.06);
    },
  },

  fire: {
    seconds: 36,
    rate: 32_000,
    make: (rate, count) => {
      const flames = sway(111, count, [5, 9, 13, 21]);
      const out = both(rate, count, (ear) => {
        const [noise, low, high] = [brown(112 + ear), filter(rate), filter(rate)];
        const [hiss, thin] = [pink(114 + ear), filter(rate)];
        return (i) => high(low(noise(), 220 + flames(i) * 320).low, 45).high * (0.35 + flames(i) * 0.4) + thin(hiss(), 2400).high * 0.03;
      });
      const roll = dice(117);
      for (let n = 0; n < count / rate / 0.055; n++) {
        const loud = 0.03 + roll() ** 7 * 0.8;
        const long = rate * (0.0008 + roll() * 0.004 + loud * 0.004);
        const [noise, body] = [white(120 + n), filter(rate)];
        const tone = 900 + roll() * 3600;
        // Crackles come in small bursts.
        const at = Math.floor((Math.floor(roll() * 46) / 46 + roll() ** 2 * 0.02) * count);
        strike(out, at, Math.floor(long * 7), roll() * 1.2 - 0.6, (i) => body(noise(), tone, 1.6).band * Math.exp(-i / long) * loud * 2);
      }
      return level(out, 0.085);
    },
  },

  night: {
    seconds: 40,
    make: (rate, count) => {
      const air = sway(131, count);
      const out = both(rate, count, (ear) => {
        const [noise, low] = [brown(132 + ear), filter(rate)];
        return (i) => low(noise(), 300).low * (0.12 + air(i) * 0.06);
      });
      const roll = dice(134);
      for (let cricket = 0; cricket < 6; cricket++) {
        const [tone, side, far] = [3900 + roll() * 900, roll() * 1.9 - 0.95, 0.3 + roll() * 0.7];
        const every = count / Math.round(count / rate / (0.62 + roll() * 0.5));
        const start = roll() * every;
        const pulses = 3 + Math.floor(roll() * 2);
        for (let at = start; at < count; at += every)
          for (let p = 0; p < pulses; p++) {
            const long = Math.floor(rate * 0.017);
            strike(out, Math.floor(at + p * rate * 0.031), long, side, (i) => Math.sin((i / rate) * tone * TAU) * Math.sin((Math.PI * i) / long) ** 2 * 0.055 * far);
          }
      }
      return level(out, 0.05);
    },
  },
};

export interface AircraftSound {
  label: string;
  /** Shares of the deep rumble, the air along the hull, and the ventilation. */
  rumble: number;
  air: number;
  vents: number;
  /** Where the air noise lies, in hertz. */
  color: number;
  /** Tones of engines or propellers, in hertz, with their loudness. */
  tones: [number, number][];
  /** Two engines that are never quite in step. */
  beat: number;
}

/** Guesses, from how these cabins are usually described. */
export const AIRCRAFT_SOUNDS: Record<string, AircraftSound> = {
  a350: { label: 'Airbus A350', rumble: 0.62, air: 0.42, vents: 0.16, color: 420, tones: [[92, 0.02], [184, 0.009]], beat: 0.25 },
  a380: { label: 'Airbus A380', rumble: 0.7, air: 0.34, vents: 0.13, color: 360, tones: [[78, 0.022], [156, 0.008]], beat: 0.2 },
  a330: { label: 'Airbus A330', rumble: 0.66, air: 0.55, vents: 0.2, color: 480, tones: [[104, 0.034], [208, 0.012]], beat: 0.35 },
  a320: { label: 'Airbus A320', rumble: 0.55, air: 0.7, vents: 0.27, color: 640, tones: [[122, 0.03], [244, 0.016], [488, 0.006]], beat: 0.5 },
  a220: { label: 'Airbus A220', rumble: 0.52, air: 0.6, vents: 0.24, color: 600, tones: [[98, 0.03], [196, 0.014]], beat: 0.4 },
  737: { label: 'Boeing 737', rumble: 0.58, air: 0.82, vents: 0.28, color: 720, tones: [[116, 0.036], [232, 0.018]], beat: 0.55 },
  777: { label: 'Boeing 777', rumble: 0.85, air: 0.55, vents: 0.18, color: 440, tones: [[72, 0.05], [144, 0.02]], beat: 0.3 },
  787: { label: 'Boeing 787', rumble: 0.66, air: 0.44, vents: 0.17, color: 430, tones: [[86, 0.024], [172, 0.01]], beat: 0.25 },
  747: { label: 'Boeing 747', rumble: 0.82, air: 0.62, vents: 0.2, color: 470, tones: [[88, 0.036], [176, 0.014]], beat: 0.4 },
  767: { label: 'Boeing 767 and 757', rumble: 0.7, air: 0.66, vents: 0.24, color: 560, tones: [[106, 0.04], [212, 0.016]], beat: 0.45 },
  717: { label: 'Boeing 717', rumble: 0.5, air: 0.78, vents: 0.26, color: 760, tones: [[132, 0.028], [264, 0.016], [528, 0.007]], beat: 0.6 },
  atr: { label: 'ATR 72', rumble: 0.6, air: 0.6, vents: 0.22, color: 520, tones: [[98, 0.2], [196, 0.09], [294, 0.045], [392, 0.02]], beat: 0.5 },
};

function aircraft(sound: AircraftSound, rate: number, count: number): Stereo {
  const seconds = count / rate;
  // Whole numbers of waves, so that the loop closes.
  const whole = (hertz: number) => Math.round(hertz * seconds) / seconds;
  const [drift, bumps] = [sway(141, count, [1, 2, 3]), sway(142, count, [3, 5, 7])];
  const out = both(rate, count, (ear) => {
    const [deep, low, floor] = [brown(143 + ear), filter(rate), filter(rate)];
    const [hull, body, top] = [pink(145 + ear), filter(rate), filter(rate)];
    const [vent, high, soft] = [pink(147 + ear), filter(rate), filter(rate)];
    return (i) => {
      const rumble = floor(low(deep(), 130 + bumps(i) * 40).low, 28).high * sound.rumble * (0.85 + bumps(i) * 0.3);
      const air = top(body(hull(), sound.color * (0.92 + drift(i) * 0.16), 0.6).low, 60).high * sound.air;
      const vents = soft(high(vent(), 1500).high, 5200).low * sound.vents;
      return rumble * 0.9 + air + vents;
    };
  });
  for (const [ear, wave] of out.entries()) {
    const side = ear ? 1 : -1;
    for (let i = 0; i < count; i++) {
      const t = i / rate;
      let tone = 0;
      for (const [hertz, loud] of sound.tones) {
        const [a, b] = [whole(hertz), whole(hertz + sound.beat)];
        tone += (Math.sin(TAU * a * t + side * 0.4) + Math.sin(TAU * b * t - side * 0.4)) * loud * 0.5;
      }
      wave[i] = (wave[i] as number) + tone * (0.75 + drift(i) * 0.5);
    }
  }
  return level(out, 0.1);
}

/** A loop of this sound, and the rate it was made for. */
export function render(name: string, usual: number): { rate: number; ears: Stereo } {
  const own = name.startsWith('aircraft:') ? AIRCRAFT_SOUNDS[name.slice(9)] : undefined;
  if (own) {
    const rate = Math.min(usual, 32_000);
    return { rate, ears: aircraft(own, rate, Math.floor(rate * 32)) };
  }
  const nature = NATURE[name];
  if (!nature) throw new Error(`There is no sound called ${name}`);
  const rate = Math.min(usual, nature.rate ?? 48_000);
  return { rate, ears: level(nature.make(rate, Math.floor(rate * nature.seconds)), name === 'white' ? 0.07 : 0.1 * (name === 'forest' ? 0.6 : name === 'night' ? 0.5 : 1)) };
}
