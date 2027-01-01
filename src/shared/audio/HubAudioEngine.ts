/**
 * Shared Hub Audio Engine (PR 2A).
 *
 * Reusable across Last Stand, Crownfall, and all future AdGames titles.
 * Supports real decoded AudioBuffer SFX with:
 * - Pitch & gain micro-variation (prevents repetitive "machine-gun" fatigue)
 * - Per-sound cooldowns & voice limiting (mobile CPU/speaker protection)
 * - Separate SFX & Ambience gain buses with persisted localStorage preferences
 * - Master DynamicsCompressor bus so stacked gunfire stays punchy without clipping
 * - Graceful fallback if Web Audio or any individual file fails to load/decode
 */

export interface AudioSfxEntry {
  url: string;
  baseGain?: number;
  minPitch?: number;
  maxPitch?: number;
  cooldownMs?: number;
  maxVoices?: number;
  /** Seconds to loop between. An MP3 starts and ends with a little silence, and looping over it is heard. */
  loop?: [number, number];
}

export type AudioManifest = Record<string, AudioSfxEntry>;

export interface AudioPrefs {
  muted: boolean;
  sfxVolume: number;
  ambienceVolume: number;
}

export interface PlaySfxOptions {
  gainScale?: number;
  pitchScale?: number;
  pan?: number; // -1 (left) .. 1 (right)
  force?: boolean;
}

const PREFS_STORAGE_KEY = 'adgames_audio_prefs_v1';
const DEFAULT_PREFS: AudioPrefs = {
  muted: false,
  sfxVolume: 0.85,
  ambienceVolume: 0.4,
};
const MAX_TOTAL_SFX_VOICES = 16;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function readStoredPrefs(): AudioPrefs {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_PREFS };
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<AudioPrefs>;
    return {
      muted: Boolean(parsed.muted),
      sfxVolume:
        typeof parsed.sfxVolume === 'number' ? clamp01(parsed.sfxVolume) : DEFAULT_PREFS.sfxVolume,
      ambienceVolume:
        typeof parsed.ambienceVolume === 'number'
          ? clamp01(parsed.ambienceVolume)
          : DEFAULT_PREFS.ambienceVolume,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function writeStoredPrefs(prefs: AudioPrefs): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore storage quota or private-mode errors */
  }
}

export class HubAudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;

  private prefs: AudioPrefs = readStoredPrefs();
  private manifests = new Map<string, AudioManifest>();
  private entries = new Map<string, AudioSfxEntry>();
  private buffers = new Map<string, AudioBuffer>();
  private failedIds = new Set<string>();
  private preloadPromises = new Map<string, Promise<number>>();

  private lastPlayedMs = new Map<string, number>();
  private activeVoicesPerId = new Map<string, number>();
  private totalActiveVoices = 0;

  private activeAmbience: {
    id: string;
    source: AudioBufferSourceNode;
    gain: GainNode;
  } | null = null;

  public unlock(): boolean {
    if (typeof window === 'undefined') return false;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return false;
      try {
        this.ctx = new AudioCtx();
        this.buildBuses();
      } catch {
        return false;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  public setSuspended(suspended: boolean): void {
    const change = suspended ? this.ctx?.suspend() : this.ctx?.resume();
    change?.catch(() => {});
  }

  private buildBuses(): void {
    if (!this.ctx) return;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 4.5;
    comp.attack.value = 0.003;
    comp.release.value = 0.18;
    comp.connect(this.ctx.destination);
    this.compressor = comp;

    const sfx = this.ctx.createGain();
    sfx.gain.value = this.prefs.muted ? 0 : this.prefs.sfxVolume;
    sfx.connect(comp);
    this.sfxGain = sfx;

    const amb = this.ctx.createGain();
    amb.gain.value = this.prefs.muted ? 0 : this.prefs.ambienceVolume;
    amb.connect(comp);
    this.ambienceGain = amb;
  }

  public getPrefs(): AudioPrefs {
    return { ...this.prefs };
  }

  public setMuted(muted: boolean): void {
    this.prefs.muted = Boolean(muted);
    this.applyBusVolumes();
    writeStoredPrefs(this.prefs);
  }

  public setSfxVolume(volume: number): void {
    this.prefs.sfxVolume = clamp01(volume);
    this.applyBusVolumes();
    writeStoredPrefs(this.prefs);
  }

  public setAmbienceVolume(volume: number): void {
    this.prefs.ambienceVolume = clamp01(volume);
    this.applyBusVolumes();
    writeStoredPrefs(this.prefs);
  }

  private applyBusVolumes(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.sfxGain) {
      this.sfxGain.gain.setTargetAtTime(this.prefs.muted ? 0 : this.prefs.sfxVolume, t, 0.02);
    }
    if (this.ambienceGain) {
      this.ambienceGain.gain.setTargetAtTime(
        this.prefs.muted ? 0 : this.prefs.ambienceVolume,
        t,
        0.04
      );
    }
  }

  public registerPack(packId: string, manifest: AudioManifest): void {
    this.manifests.set(packId, manifest);
    for (const [id, entry] of Object.entries(manifest)) {
      this.entries.set(id, entry);
    }
  }

  /**
   * Fetches and decodes every sound in a registered pack.
   * Deduplicates concurrent calls and returns the number of successfully loaded clips.
   */
  public preloadPack(packId: string): Promise<number> {
    const existing = this.preloadPromises.get(packId);
    if (existing) return existing;

    const manifest = this.manifests.get(packId);
    if (!manifest) return Promise.resolve(0);

    const task = (async () => {
      if (!this.unlock() || !this.ctx) return 0;
      const ctx = this.ctx;
      let loaded = 0;

      await Promise.all(
        Object.entries(manifest).map(async ([id, entry]) => {
          if (this.buffers.has(id)) {
            loaded += 1;
            return;
          }
          if (this.failedIds.has(id)) return;
          try {
            const res = await fetch(entry.url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const arrayBuf = await res.arrayBuffer();
            const audioBuf = await ctx.decodeAudioData(arrayBuf);
            this.buffers.set(id, audioBuf);
            loaded += 1;
          } catch {
            this.failedIds.add(id);
          }
        })
      );

      return loaded;
    })();

    this.preloadPromises.set(packId, task);
    return task;
  }

  /** Adds a sound the game computed itself, next to the downloaded ones. */
  public registerBuffer(id: string, buffer: AudioBuffer, entry: Omit<AudioSfxEntry, 'url'>): void {
    this.entries.set(id, { url: '', ...entry });
    this.buffers.set(id, buffer);
  }

  public hasBuffer(id: string): boolean {
    return this.buffers.has(id);
  }

  public playSfx(id: string, opts: PlaySfxOptions = {}): boolean {
    if (this.prefs.muted || this.prefs.sfxVolume <= 0.001) return false;
    if (!this.ctx || !this.sfxGain) {
      if (!this.unlock() || !this.ctx || !this.sfxGain) return false;
    }

    const buffer = this.buffers.get(id);
    const entry = this.entries.get(id);
    if (!buffer || !entry) return false;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const cooldown = entry.cooldownMs ?? 30;
    const prevMs = this.lastPlayedMs.get(id) ?? -Infinity;
    if (!opts.force && nowMs - prevMs < cooldown) return false;

    const activeForId = this.activeVoicesPerId.get(id) ?? 0;
    const maxVoices = entry.maxVoices ?? 4;
    if (!opts.force && (activeForId >= maxVoices || this.totalActiveVoices >= MAX_TOTAL_SFX_VOICES)) {
      return false;
    }

    try {
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;

      const minP = entry.minPitch ?? 0.96;
      const maxP = entry.maxPitch ?? 1.04;
      const randomPitch = minP + Math.random() * (maxP - minP);
      source.playbackRate.value = Math.max(0.5, Math.min(2.0, randomPitch * (opts.pitchScale ?? 1)));

      const gainNode = this.ctx.createGain();
      const baseGain = entry.baseGain ?? 0.75;
      gainNode.gain.value = Math.max(0, Math.min(1.5, baseGain * (opts.gainScale ?? 1)));

      if (
        typeof opts.pan === 'number' &&
        Math.abs(opts.pan) > 0.01 &&
        typeof this.ctx.createStereoPanner === 'function'
      ) {
        const panner = this.ctx.createStereoPanner();
        panner.pan.value = Math.max(-1, Math.min(1, opts.pan));
        source.connect(gainNode);
        gainNode.connect(panner);
        panner.connect(this.sfxGain);
      } else {
        source.connect(gainNode);
        gainNode.connect(this.sfxGain);
      }

      this.lastPlayedMs.set(id, nowMs);
      this.activeVoicesPerId.set(id, activeForId + 1);
      this.totalActiveVoices += 1;

      source.onended = () => {
        const cur = this.activeVoicesPerId.get(id) ?? 1;
        this.activeVoicesPerId.set(id, Math.max(0, cur - 1));
        this.totalActiveVoices = Math.max(0, this.totalActiveVoices - 1);
        source.disconnect();
        gainNode.disconnect();
      };

      source.start(0);
      return true;
    } catch {
      return false;
    }
  }

  public playAmbience(id: string, fadeMs = 450): boolean {
    if (!this.ctx || !this.ambienceGain) {
      if (!this.unlock() || !this.ctx || !this.ambienceGain) return false;
    }
    const buffer = this.buffers.get(id);
    const entry = this.entries.get(id);
    if (!buffer || !entry) return false;
    if (this.activeAmbience?.id === id) return true;

    this.stopAmbience(fadeMs);

    try {
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      if (entry.loop) [source.loopStart, source.loopEnd] = entry.loop;

      const gain = this.ctx.createGain();
      const targetGain = entry.baseGain ?? 0.35;
      const now = this.ctx.currentTime;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.001, targetGain), now + fadeMs / 1000);

      source.connect(gain);
      gain.connect(this.ambienceGain);
      source.start(0, entry.loop?.[0] ?? 0);

      this.activeAmbience = { id, source, gain };
      return true;
    } catch {
      return false;
    }
  }

  public stopAmbience(fadeMs = 300): void {
    if (!this.activeAmbience || !this.ctx) return;
    const { source, gain } = this.activeAmbience;
    this.activeAmbience = null;
    try {
      const now = this.ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
      gain.gain.linearRampToValueAtTime(0, now + fadeMs / 1000);
      source.stop(now + fadeMs / 1000 + 0.05);
    } catch {
      /* ignore already-stopped source */
    }
  }

  public dispose(): void {
    this.stopAmbience(50);
    this.buffers.clear();
    this.preloadPromises.clear();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.compressor = null;
    this.sfxGain = null;
    this.ambienceGain = null;
  }
}

export const hubAudio = new HubAudioEngine();
