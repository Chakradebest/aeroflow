import { useEffect, useRef, useSyncExternalStore } from 'react';
import { statusAt } from '../flight/route';
import { current, usePreferences, useSession } from '../lib/state';
import { attitudeAt } from '../flight/attitude';
import { wayOf } from '../flight/way';
import { mixOf } from './library';
import { mixer } from './mixer';

export const useMixer = () => useSyncExternalStore(mixer.watch, mixer.read);

/** The user silenced this flight by hand. */
let silenced = '';
export const silence = (yes: boolean) => {
  const { session } = current();
  silenced = yes && session ? String(session.startedAt) : '';
};

/** Lets a flight sound like something, from take-off to landing. Used once, by the app itself. */
export function useFlightSound() {
  const session = useSession();
  const { soundVolume, soundFade, flightSound, soundMixes, soundPauses } = usePreferences();
  useEffect(() => mixer.setMaster(soundVolume, soundFade), [soundVolume, soundFade]);

  const flight = session?.flight;
  const id = flight ? String(session.startedAt) : '';
  const held = session?.pausedAt != null && soundPauses;
  const flew = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `id` stands for the flight.
  useEffect(() => {
    if (!flight) {
      // Landed: the sound of the flight goes, but not a mix that was started without one.
      if (flew.current) mixer.pause(4);
      flew.current = false;
      return;
    }
    flew.current = true;
    const mix = mixOf(flightSound, flight.aircraft, soundMixes);
    if (held || silenced === id || Object.keys(mix).length === 0) mixer.pause();
    else mixer.play(mix);
  }, [id, held, flightSound, soundMixes]);

  useEffect(() => {
    if (!flight) return;
    const timer = setInterval(() => {
      const { session } = current();
      if (!session?.flight || !session.totalSecs) return;
      const here = statusAt(session.flight, wayOf(session, Date.now()));
      const { path } = attitudeAt(session.flight, here.flownKm);
      mixer.fly(Math.max(-1, Math.min(1, path / 5)), here.height / 11_000);
    }, 2000);
    return () => clearInterval(timer);
  }, [flight]);

  // Browsers keep sound back until the user has touched something, for example after a restart.
  useEffect(() => {
    const wake = () => mixer.read().playing && mixer.play();
    addEventListener('pointerdown', wake, { once: true });
    return () => removeEventListener('pointerdown', wake);
  }, []);
}
