/**
 * Audio preferences: master, music and effects, as three independent switches.
 *
 * The sound engine already had one mute, shared with the Hub. Three channels is what the settings
 * panel asks for, and it stays honest by keeping them separate all the way down: the master switch
 * is the old mute, and music and effects gate their own paths rather than being folded into it.
 *
 * Everything defaults to on, because a player who has never opened settings should hear the game.
 */

export interface AudioPrefs {
  master: boolean;
  music: boolean;
  sfx: boolean;
}

export type AudioChannel = keyof AudioPrefs;

const STORAGE_KEY = 'ls-audio-prefs';
const CHANGE_EVENT = 'ls-audio-prefs-change';

export const DEFAULT_AUDIO_PREFS: AudioPrefs = { master: true, music: true, sfx: true };

function read(): AudioPrefs {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_AUDIO_PREFS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_PREFS };
    const parsed = JSON.parse(raw) as Partial<AudioPrefs>;
    // A malformed or partial record must never silence a channel the player did not turn off.
    return {
      master: typeof parsed.master === 'boolean' ? parsed.master : true,
      music: typeof parsed.music === 'boolean' ? parsed.music : true,
      sfx: typeof parsed.sfx === 'boolean' ? parsed.sfx : true,
    };
  } catch {
    return { ...DEFAULT_AUDIO_PREFS };
  }
}

let current: AudioPrefs = read();

export function getAudioPrefs(): AudioPrefs {
  return { ...current };
}

export function setAudioPrefs(patch: Partial<AudioPrefs>): AudioPrefs {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    /* storage can be blocked; the session still uses the value */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: getAudioPrefs() }));
  }
  return getAudioPrefs();
}

/** Flip one channel and return the new set. */
export function toggleAudioChannel(channel: AudioChannel): AudioPrefs {
  return setAudioPrefs({ [channel]: !current[channel] } as Partial<AudioPrefs>);
}

export function onAudioPrefsChange(listener: (prefs: AudioPrefs) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<AudioPrefs>).detail;
    if (detail && typeof detail.master === 'boolean') listener(detail);
  };
  window.addEventListener(CHANGE_EVENT, handler);
  return () => window.removeEventListener(CHANGE_EVENT, handler);
}

/** Test seam: drop the stored value and go back to the defaults. */
export function resetAudioPrefs(): AudioPrefs {
  current = { ...DEFAULT_AUDIO_PREFS };
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignored */
  }
  return getAudioPrefs();
}
