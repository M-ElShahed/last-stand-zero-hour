/**
 * Crownfall's own sounds: bow, catapult, magic, coins, hammer, horn and a lute-and-drum loop.
 *
 * They are computed on the device once, in idle time, and handed to the Hub's audio engine as
 * ordinary buffers, so there is nothing to download. Every synth below is a pure function of its
 * seed, which lets a test check them without a browser.
 */
import { hubAudio } from '../../shared/audio';

export const CF_SFX_RATE = 32000;
const CF_MUSIC_RATE = 22050;

type Rng = () => number;
const seeded = (seed: number): Rng => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return (seed / 4294967296) * 2 - 1;
};

/** Fast rise, exponential fall; `decay` is the time constant in seconds. */
const env = (t: number, attack: number, decay: number): number => (t < 0 ? 0 : Math.min(1, t / attack) * Math.exp(-Math.max(0, t - attack) / decay));

/** Mixes `seconds` of a per-sample voice into `out` from time `at`. */
function voice(out: Float32Array, rate: number, at: number, seconds: number, sample: (t: number) => number): void {
  const from = Math.floor(at * rate);
  const n = Math.min(out.length - from, Math.floor(seconds * rate));
  for (let i = 0; i < n; i++) out[from + i] += sample(i / rate);
}

/** Noise through a resonant band that glides from f0 to f1: air, wood scrapes and rumble. */
function air(out: Float32Array, rate: number, rng: Rng, at: number, seconds: number, f0: number, f1: number, q: number, shape: (t: number) => number): void {
  let low = 0;
  let band = 0;
  voice(out, rate, at, seconds, (t) => {
    const f = 2 * Math.sin((Math.PI * Math.min(rate / 6, f0 * (f1 / f0) ** (t / seconds))) / rate);
    low += f * band;
    band += f * (rng() - low - band / q);
    return band * shape(t);
  });
}

/** A plucked string (Karplus-Strong). `wrap` folds the tail back to the start, for loops. */
function pluck(out: Float32Array, rate: number, rng: Rng, at: number, freq: number, seconds: number, gain: number, damp: number, wrap = false): void {
  const size = Math.round(rate / freq);
  const line = new Float32Array(size);
  let soft = 0;
  for (let i = 0; i < size; i++) line[i] = soft += (rng() - soft) * 0.45;
  const from = Math.floor(at * rate);
  const n = Math.floor(seconds * rate);
  for (let i = 0; i < n; i++) {
    const k = i % size;
    const v = line[k];
    line[k] = damp * 0.5 * (v + line[(k + 1) % size]);
    const o = from + i;
    if (o >= out.length && !wrap) break;
    out[o % out.length] += v * gain * Math.min(1, (n - i) / (rate * 0.05));
  }
}

const tone = (out: Float32Array, rate: number, at: number, seconds: number, f0: number, f1: number, gain: number, attack: number, decay: number): void => {
  let phase = 0;
  voice(out, rate, at, seconds, (t) => {
    phase += (2 * Math.PI * f0 * (f1 / f0) ** (t / seconds)) / rate;
    return Math.sin(phase) * gain * env(t, attack, decay);
  });
};

/** A knock on wood: two short damped partials and a little grit. */
function knock(out: Float32Array, rng: Rng, at: number, freq: number, gain: number): void {
  tone(out, CF_SFX_RATE, at, 0.16, freq, freq * 0.85, gain, 0.002, 0.03);
  tone(out, CF_SFX_RATE, at, 0.1, freq * 2.7, freq * 2.5, gain * 0.35, 0.001, 0.014);
  air(out, CF_SFX_RATE, rng, at, 0.05, 1400, 900, 1.5, (t) => gain * 0.25 * env(t, 0.002, 0.01));
}

const R = CF_SFX_RATE;
const SYNTHS = {
  /** A soft string note, then the arrow's breath. No bang, no low thump and little hiss: those sound like a gun. */
  cf_bow: (o: Float32Array, g: Rng) => {
    tone(o, R, 0, 0.2, 310, 265, 0.34, 0.006, 0.035);
    tone(o, R, 0, 0.14, 620, 560, 0.1, 0.005, 0.02);
    air(o, R, g, 0.02, 0.3, 1150, 620, 3, (t) => 0.75 * env(t, 0.07, 0.06));
    let soft = 0;
    for (let i = 0; i < o.length; i++) o[i] = soft += (o[i] - soft) * 0.32;
  },
  /** The arm slams its stop, the frame groans and the stone goes over. */
  cf_catapult: (o: Float32Array, g: Rng) => {
    knock(o, g, 0, 170, 0.8);
    knock(o, g, 0.07, 120, 0.5);
    air(o, R, g, 0.05, 0.5, 900, 260, 2, (t) => 0.6 * env(t, 0.12, 0.13));
  },
  cf_boulder: (o: Float32Array, g: Rng) => {
    tone(o, R, 0, 0.5, 95, 42, 0.75, 0.006, 0.12);
    air(o, R, g, 0, 0.6, 420, 130, 1.2, (t) => 0.9 * env(t, 0.006, 0.12));
    for (let i = 0; i < 5; i++) knock(o, g, 0.1 + i * 0.07 + Math.abs(g()) * 0.03, 260 + Math.abs(g()) * 300, 0.14);
  },
  /** Glassy bell partials rising over a breath of cold air. */
  cf_magic: (o: Float32Array, g: Rng) => {
    [880, 1318.5, 1760, 2637].forEach((f, i) => tone(o, R, i * 0.035, 0.5, f, f * 1.01, 0.24 / (1 + i * 0.5), 0.006, 0.11));
    air(o, R, g, 0, 0.35, 1800, 4200, 3, (t) => 0.22 * env(t, 0.06, 0.09));
  },
  cf_hit: (o: Float32Array, g: Rng) => {
    knock(o, g, 0, 330, 0.55);
    tone(o, R, 0, 0.09, 2100, 2050, 0.1, 0.001, 0.02);
  },
  /** Armour folding onto the road. */
  cf_down: (o: Float32Array, g: Rng) => {
    for (const [at, f] of [[0, 1240], [0.05, 1730], [0.11, 980]]) {
      tone(o, R, at, 0.18, f, f * 0.995, 0.13, 0.001, 0.035);
      tone(o, R, at, 0.12, f * 1.47, f * 1.46, 0.08, 0.001, 0.02);
    }
    air(o, R, g, 0.02, 0.22, 380, 160, 1.3, (t) => 0.6 * env(t, 0.008, 0.045));
  },
  cf_coin: (o: Float32Array) => {
    tone(o, R, 0, 0.12, 1975.5, 1975.5, 0.3, 0.001, 0.03);
    tone(o, R, 0.055, 0.4, 2637, 2637, 0.34, 0.001, 0.09);
    tone(o, R, 0.055, 0.25, 5274, 5274, 0.08, 0.001, 0.04);
  },
  /** Three hammer blows and a small chord: something got built. */
  cf_build: (o: Float32Array, g: Rng) => {
    [0, 0.11, 0.22].forEach((at, i) => knock(o, g, at, 300 + i * 45, 0.6));
    [293.7, 440, 587.3].forEach((f, i) => pluck(o, R, g, 0.3 + i * 0.03, f, 0.55, 0.35, 0.985));
  },
  /** A war horn: two held notes with slow, breathy harmonics. */
  cf_horn: (o: Float32Array, g: Rng) => {
    for (const [at, len, f] of [[0, 0.42, 146.8], [0.38, 0.95, 220]]) {
      let phase = 0;
      let soft = 0;
      voice(o, R, at, len, (t) => {
        phase += (2 * Math.PI * f * (1 + 0.004 * Math.sin(t * 34)) * Math.min(1, 0.94 + t)) / R;
        const shape = Math.min(1, t / 0.07) * Math.min(1, (len - t) / 0.16);
        let s = g() * 0.05;
        for (let h = 1; h <= 7; h++) s += Math.sin(phase * h) / h ** (1.9 - shape * 0.6);
        soft += (s - soft) * 0.35;
        return soft * shape * 0.3;
      });
    }
  },
  /** Something heavy against the keep's gate. */
  cf_gate: (o: Float32Array, g: Rng) => {
    tone(o, R, 0, 0.35, 130, 62, 0.8, 0.004, 0.08);
    knock(o, g, 0, 150, 0.6);
    air(o, R, g, 0.01, 0.25, 600, 250, 1.5, (t) => 0.35 * env(t, 0.004, 0.05));
  },
} satisfies Record<string, (out: Float32Array, rng: Rng) => void>;

export type CfSfx = keyof typeof SYNTHS;

const SECONDS: Record<CfSfx, number> = {
  cf_bow: 0.34, cf_catapult: 0.62, cf_boulder: 0.75, cf_magic: 0.65, cf_hit: 0.18,
  cf_down: 0.34, cf_coin: 0.5, cf_build: 1.0, cf_horn: 1.4, cf_gate: 0.4,
};

/** Loudness, pitch spread, and how often each may repeat, so a busy road stays a texture, not a wall. */
const MIX: Record<CfSfx, { baseGain: number; minPitch?: number; maxPitch?: number; cooldownMs: number; maxVoices: number }> = {
  cf_bow: { baseGain: 0.3, minPitch: 0.94, maxPitch: 1.08, cooldownMs: 80, maxVoices: 3 },
  cf_catapult: { baseGain: 0.6, cooldownMs: 120, maxVoices: 2 },
  cf_boulder: { baseGain: 0.6, cooldownMs: 120, maxVoices: 2 },
  cf_magic: { baseGain: 0.32, minPitch: 0.94, maxPitch: 1.06, cooldownMs: 120, maxVoices: 2 },
  cf_hit: { baseGain: 0.3, minPitch: 0.88, maxPitch: 1.14, cooldownMs: 70, maxVoices: 3 },
  cf_down: { baseGain: 0.38, minPitch: 0.9, maxPitch: 1.12, cooldownMs: 90, maxVoices: 3 },
  cf_coin: { baseGain: 0.34, minPitch: 0.97, maxPitch: 1.06, cooldownMs: 60, maxVoices: 3 },
  cf_build: { baseGain: 0.6, cooldownMs: 150, maxVoices: 2 },
  cf_horn: { baseGain: 0.5, minPitch: 1, maxPitch: 1, cooldownMs: 1000, maxVoices: 1 },
  cf_gate: { baseGain: 0.55, cooldownMs: 200, maxVoices: 2 },
};

/** Scales to a shared peak and fades the last few milliseconds, so nothing clips or clicks. */
function finish(out: Float32Array, rate: number, fade = true): Float32Array {
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const tail = Math.floor(rate * 0.012);
  for (let i = 0; i < out.length; i++) out[i] *= (0.9 / (peak || 1)) * (fade ? Math.min(1, (out.length - 1 - i) / tail) : 1);
  return out;
}

export const CF_SFX_IDS = Object.keys(SYNTHS) as CfSfx[];

export function renderSfx(id: CfSfx): Float32Array {
  const out = new Float32Array(Math.ceil(SECONDS[id] * CF_SFX_RATE));
  SYNTHS[id](out, seeded(CF_SFX_IDS.indexOf(id) * 7919 + 11));
  return finish(out, CF_SFX_RATE);
}

/** Eight bars of D dorian for lute, low string and frame drum. Tails wrap, so it loops without a seam. */
export function renderMusic(): Float32Array {
  const beat = 60 / 104;
  const out = new Float32Array(Math.round(beat * 32 * CF_MUSIC_RATE));
  const rng = seeded(1337);
  const hz = (semitonesFromD4: number) => 293.66 * 2 ** (semitonesFromD4 / 12);
  // Half-beat steps; null rests.
  const melody: Array<number | null> = [
    0, null, 7, 5, 3, null, 2, 0, 3, null, 5, 7, 5, null, null, null,
    10, null, 9, 7, 5, null, 3, 5, 7, null, null, 5, 7, null, null, null,
    12, null, 10, 9, 7, null, 5, 7, 9, null, 7, 5, 3, null, 2, null,
    0, 2, 3, 5, 7, null, 3, null, 2, null, -2, null, 0, null, null, null,
  ];
  melody.forEach((n, i) => {
    if (n !== null) pluck(out, CF_MUSIC_RATE, rng, (i * beat) / 2, hz(n), 1.5, i % 4 === 0 ? 0.5 : 0.38, 0.994, true);
  });
  const roots = [-24, -24, -14, -17, -12, -19, -21, -24];
  roots.forEach((n, bar) => {
    for (const [step, up] of [[0, 0], [1.5, 7], [2, 12], [3, 7]]) pluck(out, CF_MUSIC_RATE, rng, (bar * 4 + step) * beat, hz(n + up), 1.6, 0.42, 0.996, true);
    for (const [step, gain] of [[0, 0.5], [1.5, 0.22], [2, 0.36], [3, 0.2], [3.5, 0.2]]) {
      const at = (bar * 4 + step) * beat;
      tone(out, CF_MUSIC_RATE, at, 0.3, 105, 68, gain, 0.005, 0.07);
      air(out, CF_MUSIC_RATE, rng, at, 0.08, 900, 400, 1.2, (t) => gain * 0.3 * env(t, 0.003, 0.018));
    }
  });
  return finish(out, CF_MUSIC_RATE, false);
}

export const CF_MUSIC_ID = 'cf_music';
let loading: Promise<void> | null = null;

/** Builds every sound once, one per idle slot, effects first. Needs no user gesture. */
export function loadCrownfallSounds(): Promise<void> {
  if (loading) return loading;
  const add = (id: string, samples: Float32Array, rate: number, entry: Parameters<typeof hubAudio.registerBuffer>[2]) => {
    const buffer = new AudioBuffer({ length: samples.length, numberOfChannels: 1, sampleRate: rate });
    buffer.getChannelData(0).set(samples);
    hubAudio.registerBuffer(id, buffer, entry);
  };
  loading = (async () => {
    if (typeof AudioBuffer === 'undefined') return;
    for (const id of CF_SFX_IDS) {
      await new Promise((r) => setTimeout(r, 16));
      add(id, renderSfx(id), CF_SFX_RATE, MIX[id]);
    }
    await new Promise((r) => setTimeout(r, 16));
    add(CF_MUSIC_ID, renderMusic(), CF_MUSIC_RATE, { baseGain: 0.55 });
  })();
  return loading;
}
