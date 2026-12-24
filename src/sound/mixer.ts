/** Plays a mix. Every change is faded, so nothing ever clicks or jumps. */
import type { Mix } from './library';
import type { Stereo } from './synth';

interface Channel {
  gain: GainNode;
  source: AudioBufferSourceNode | undefined;
  wanted: number;
}

export interface MixerState {
  playing: boolean;
  mix: Mix;
  /** Being calculated right now. */
  waiting: string[];
  preview: string | undefined;
  problem: string;
}

/** Ears hear loudness roughly in steps like this, not evenly. */
const loudness = (percent: number) => (percent / 100) ** 2 * 1.6;

export class Mixer {
  private context: AudioContext | undefined;
  private master: GainNode | undefined;
  /** Closes a little when the aircraft slows down and descends. */
  private hull: BiquadFilterNode | undefined;
  private readonly channels = new Map<string, Channel>();
  private readonly loops = new Map<string, Promise<AudioBuffer>>();
  private worker: Worker | undefined;
  private volume = 70;
  private fade = 3;
  private previews: { id: string; source: AudioBufferSourceNode; gain: GainNode; timer: number } | undefined;
  private state: MixerState = { playing: false, mix: {}, waiting: [], preview: undefined, problem: '' };
  private readonly watchers = new Set<() => void>();

  read = () => this.state;
  watch = (then: () => void) => {
    this.watchers.add(then);
    return () => this.watchers.delete(then);
  };
  private update(change: Partial<MixerState>) {
    this.state = { ...this.state, ...change };
    for (const watcher of this.watchers) watcher();
  }

  private ready(): { context: AudioContext; master: GainNode; hull: BiquadFilterNode } {
    if (!this.context || !this.master || !this.hull) {
      const context = new AudioContext({ latencyHint: 'playback' });
      this.context = context;
      this.master = context.createGain();
      this.master.gain.value = 0;
      // Many loud sounds together are held back instead of clipping.
      const limit = context.createDynamicsCompressor();
      limit.threshold.value = -9;
      limit.knee.value = 8;
      limit.ratio.value = 10;
      this.master.connect(limit).connect(context.destination);
      this.hull = context.createBiquadFilter();
      this.hull.type = 'lowpass';
      this.hull.frequency.value = 14_000;
      this.hull.connect(this.master);
    }
    if (this.context.state === 'suspended') void this.context.resume();
    return { context: this.context, master: this.master, hull: this.hull };
  }

  private loop(id: string): Promise<AudioBuffer> {
    const known = this.loops.get(id);
    if (known) return known;
    const { context } = this.ready();
    this.worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const { worker } = this;
    this.update({ waiting: [...this.state.waiting, id] });
    const made = new Promise<AudioBuffer>((done, fail) => {
      const listen = ({ data }: MessageEvent<{ name: string; rate: number; ears: Stereo; error?: string }>) => {
        if (data.name !== id) return;
        worker.removeEventListener('message', listen);
        if (data.error) return fail(new Error(data.error));
        const buffer = context.createBuffer(2, data.ears[0].length, data.rate);
        data.ears.forEach((ear, i) => buffer.copyToChannel(ear, i));
        done(buffer);
      };
      worker.addEventListener('message', listen);
      worker.postMessage({ name: id, rate: context.sampleRate });
    });
    made
      .catch(() => {
        this.loops.delete(id);
        this.update({ problem: "This sound couldn't be made." });
      })
      .finally(() => this.update({ waiting: this.state.waiting.filter((one) => one !== id) }));
    this.loops.set(id, made);
    return made;
  }

  private ramp(param: AudioParam, to: number, seconds: number) {
    const now = this.context?.currentTime ?? 0;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(to, now + Math.max(0.03, seconds));
  }

  setMaster(volume: number, fade: number) {
    this.volume = volume;
    this.fade = fade;
    if (this.master && this.state.playing) this.ramp(this.master.gain, loudness(volume) / 1.6, 0.1);
  }

  /** Changes to this mix. New sounds fade in while the old ones fade out. */
  setMix(mix: Mix, seconds = this.fade) {
    const clean = Object.fromEntries(Object.entries(mix).filter(([, volume]) => volume > 0));
    this.update({ mix: clean });
    if (this.state.playing) this.follow(seconds);
  }

  private follow(seconds: number) {
    const { mix } = this.state;
    for (const [id, channel] of this.channels) if (!(id in mix)) this.drop(id, channel, seconds);
    for (const [id, volume] of Object.entries(mix)) {
      const channel = this.channels.get(id);
      if (channel) {
        const known = channel.wanted > 0;
        channel.wanted = loudness(volume);
        // A slider is followed at once, a new sound slowly.
        if (channel.source) this.ramp(channel.gain.gain, channel.wanted, known ? 0.08 : seconds);
      } else void this.start(id, volume, seconds);
    }
  }

  private async start(id: string, volume: number, seconds: number) {
    const { context, master, hull } = this.ready();
    const gain = context.createGain();
    gain.gain.value = 0;
    gain.connect(id.startsWith('aircraft:') ? hull : master);
    const channel: Channel = { gain, source: undefined, wanted: loudness(volume) };
    this.channels.set(id, channel);
    try {
      const buffer = await this.loop(id);
      // Taken out again while it was being made.
      if (this.channels.get(id) !== channel) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain);
      source.start(0, Math.random() * buffer.duration);
      channel.source = source;
      this.ramp(gain.gain, channel.wanted, seconds);
    } catch (error) {
      console.error(error);
      this.channels.delete(id);
    }
  }

  private drop(id: string, channel: Channel, seconds: number) {
    this.channels.delete(id);
    if (!channel.source) return channel.gain.disconnect();
    this.ramp(channel.gain.gain, 0, seconds);
    channel.source.stop((this.context?.currentTime ?? 0) + seconds + 0.1);
    channel.source.onended = () => channel.gain.disconnect();
  }

  play(mix = this.state.mix) {
    const { context, master } = this.ready();
    void context.resume();
    clearTimeout(this.resting);
    this.update({ playing: true, problem: '' });
    this.setMix(mix);
    this.ramp(master.gain, loudness(this.volume) / 1.6, this.fade);
  }

  private resting = 0;
  /** Fades out, and lets the sound card rest afterwards. */
  pause(seconds = this.fade) {
    if (!this.state.playing) return;
    this.update({ playing: false });
    if (this.master) this.ramp(this.master.gain, 0, seconds);
    this.resting = window.setTimeout(() => {
      if (this.state.playing) return;
      for (const [id, channel] of this.channels) this.drop(id, channel, 0);
      if (!this.previews) void this.context?.suspend();
    }, seconds * 1000 + 200);
  }

  /** Plays one sound for a few seconds, without touching the mix. */
  async preview(id: string | undefined) {
    const old = this.previews;
    if (old) {
      clearTimeout(old.timer);
      this.ramp(old.gain.gain, 0, 0.4);
      old.source.stop((this.context?.currentTime ?? 0) + 0.5);
      this.previews = undefined;
    }
    this.update({ preview: id });
    if (!id) return;
    const { context } = this.ready();
    const buffer = await this.loop(id).catch(() => undefined);
    if (!buffer || this.state.preview !== id) return;
    const gain = context.createGain();
    gain.gain.value = 0;
    gain.connect(context.destination);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    source.start();
    this.ramp(gain.gain, loudness(this.volume) / 1.6, 0.6);
    this.previews = { id, source, gain, timer: window.setTimeout(() => void this.preview(undefined), 10_000) };
  }

  /** Climbing is louder and brighter, descending softer. `climb` from -1 to 1, `height` from 0 to 1. */
  fly(climb: number, height: number) {
    if (!this.hull || !this.context) return;
    const hertz = 3200 + 6500 * Math.min(1, height + 0.15) + Math.max(0, climb) * 3500 + Math.min(0, climb) * 1200;
    this.hull.frequency.setTargetAtTime(hertz, this.context.currentTime, 2.5);
  }

  /** How loud it is right now, for the checks in tools/smoke.mjs. */
  measure(): Promise<number> {
    const { context, master } = this;
    if (!context || !master) return Promise.resolve(0);
    const listen = context.createAnalyser();
    listen.fftSize = 8192;
    master.connect(listen);
    return new Promise((done) =>
      setTimeout(() => {
        const values = new Float32Array(listen.fftSize);
        listen.getFloatTimeDomainData(values);
        master.disconnect(listen);
        done(Math.sqrt(values.reduce((sum, v) => sum + v * v, 0) / values.length));
      }, 300),
    );
  }
}

export const mixer = new Mixer();
(globalThis as { aeroflowSound?: Mixer }).aeroflowSound = mixer;
