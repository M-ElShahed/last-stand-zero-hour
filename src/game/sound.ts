import { getAudioPrefs, onAudioPrefsChange, type AudioPrefs } from './audioPrefs';
import {
  hubAudio,
  LAST_STAND_AUDIO_MANIFEST,
  LAST_STAND_AUDIO_PACK_ID,
  type AudioManifest,
  type PlaySfxOptions,
} from '../shared/audio';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  /** Master bus: everything goes through a compressor so stacked shots have body instead of
   *  clipping, and a short room tail so the street sounds like a street and not a test tone. */
  private comp: DynamicsCompressorNode | null = null;
  /** Offline renders schedule every event at `currentTime + scheduleOffset`, so the exact same
   *  synthesis path can be bounced to a file for review instead of a re-creation of it. */
  private scheduleOffset = 0;
  private isOfflineRender = false;
  private packRegistered = false;
  private preloadStarted = false;
  private preloadPromise: Promise<number> | null = null;
  private roomSend: GainNode | null = null;
  private roomDelay: DelayNode | null = null;
  // Start from the Hub's setting: a player who muted the Hub must not be unmuted by opening a
  // game, which is what `unlock()` did when this defaulted to false.
  public muted = hubAudio.getPrefs().muted || !getAudioPrefs().master;
  /** Music and effects are separate switches on top of the master mute, from the settings panel. */
  private prefs: AudioPrefs = getAudioPrefs();

  /** Re-read the switches. Called when the settings panel changes one, and once at construction. */
  public applyAudioPrefs(prefs: AudioPrefs = getAudioPrefs()): void {
    const musicWasAudible = this.musicAudible;
    const masterWasOff = !this.prefs.master;
    this.prefs = prefs;
    // Turning the master back on has to open the audio context, not only un-mute the graph: a
    // session that started muted never built one, so without this the sound returns only on reload.
    if (masterWasOff && prefs.master) {
      // The master lives in two places: the Hub's mute and this switch. If the Hub is not muted,
      // turning this one back on has to clear the engine's own mute as well, or the graphs stay shut.
      if (!hubAudio.getPrefs().muted) this.muted = false;
      this.resumeAudio();
    }
    if (!this.musicAudible) {
      this.stopMusicLoop();
      hubAudio.stopAmbience();
    } else if (!musicWasAudible) this.startMusic();
  }

  /** Open or resume the audio context. Safe to call repeatedly, and does not re-write the Hub mute. */
  private resumeAudio(): void {
    if (this.muted) return;
    this.ensurePackRegistered();
    hubAudio.unlock();
    this.ensureContext();
  }

  private get musicAudible(): boolean {
    // The master switch lives in two places: the Hub's mute and the panel's master. Reading only
    // this.muted would let a stored master=false start the game audible.
    return !this.muted && this.prefs.master && this.prefs.music;
  }

  private get sfxAudible(): boolean {
    return !this.muted && this.prefs.master && this.prefs.sfx;
  }

  private ensurePackRegistered(): void {
    if (this.packRegistered) return;
    hubAudio.registerPack(LAST_STAND_AUDIO_PACK_ID, LAST_STAND_AUDIO_MANIFEST);
    this.packRegistered = true;
  }

  public unlock(): void {
    this.ensurePackRegistered();
    hubAudio.setMuted(this.muted);
    // Unlocking the context is not an effects-only concern: music needs it too, so only skip when
    // the master switch is off or both channels are.
    if (this.muted || (!this.prefs.sfx && !this.prefs.music)) return;
    hubAudio.unlock();
    if (!this.preloadStarted) {
      this.preloadStarted = true;
      this.preloadPromise = hubAudio.preloadPack(LAST_STAND_AUDIO_PACK_ID);
      void this.preloadPromise.then((loaded) => {
        if (loaded > 0 && this.musicTimer !== null) this.startMusic();
      });
    }
    this.ensureContext();
  }

  /** Build the audio context if it does not exist yet, and resume it if the browser parked it. */
  private ensureContext(): void {
    if (!this.ctx) {
      // No DOM (tests, offline renders): nothing to build, and the Hub calls above already stand.
      if (typeof window === 'undefined') return;
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.buildNoiseBuffer();
      this.buildBus();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private buildNoiseBuffer(): void {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 1.0;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private buildBus(): void {
    if (!this.ctx) return;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 14;
    comp.ratio.value = 4.5;
    comp.attack.value = 0.003;
    comp.release.value = 0.22;
    comp.connect(this.bus());
    this.comp = comp;

    // A short slap off the buildings. One delay line, heavily filtered and quiet: enough to put
    // the gunshots in a space, not enough to smear them.
    const send = this.ctx.createGain();
    send.gain.value = 0.16;
    const delay = this.ctx.createDelay(0.5);
    delay.delayTime.value = 0.085;
    const feedback = this.ctx.createGain();
    feedback.gain.value = 0.18;
    const damp = this.ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2400;
    send.connect(delay);
    delay.connect(damp);
    damp.connect(feedback);
    feedback.connect(delay);
    damp.connect(comp);
    this.roomSend = send;
    this.roomDelay = delay;
  }

  private now(): number {
    return (this.ctx ? this.ctx.currentTime : 0) + this.scheduleOffset;
  }

  private bus(): AudioNode {
    return this.comp ?? this.ctx!.destination;
  }

  private room(): AudioNode | null {
    return this.roomSend;
  }

  public playShot(type: 'ar' | 'smg' | 'shotgun' | 'sniper'): void {
    if (!this.sfxAudible) return;
    if (!this.isOfflineRender) {
      const id =
        type === 'smg'
          ? 'ls_shot_smg'
          : type === 'shotgun'
            ? 'ls_shot_shotgun'
            : type === 'sniper'
              ? 'ls_shot_sniper'
              : 'ls_shot_ar';
      if (hubAudio.playSfx(id) || hubAudio.hasBuffer(id)) return;
    }
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.now();
    const pitchJitter = 0.94 + Math.random() * 0.12;

    // Noise burst (gunpowder crack)
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';

    const gain = this.ctx.createGain();
    let duration = 0.08;
    let vol = 0.14;

    if (type === 'ar') {
      filter.frequency.setValueAtTime(1100 * pitchJitter, now);
      filter.Q.value = 1.2;
      duration = 0.085;
      vol = 0.13;
    } else if (type === 'smg') {
      filter.frequency.setValueAtTime(1650 * pitchJitter, now);
      filter.Q.value = 1.8;
      duration = 0.055;
      vol = 0.095;
    } else if (type === 'shotgun') {
      filter.frequency.setValueAtTime(520 * pitchJitter, now);
      filter.Q.value = 0.7;
      duration = 0.2;
      vol = 0.24;
    } else {
      filter.frequency.setValueAtTime(1850 * pitchJitter, now);
      filter.Q.value = 0.9;
      duration = 0.22;
      vol = 0.22;
    }

    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.bus());
    src.start(now);
    src.stop(now + duration);

    // Low mechanical punch
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = type === 'shotgun' || type === 'sniper' ? 'triangle' : 'sine';
    const baseFreq = type === 'shotgun' ? 115 : type === 'sniper' ? 160 : 190;
    osc.frequency.setValueAtTime(baseFreq * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + duration * 0.9);
    oscGain.gain.setValueAtTime(vol * 0.85, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + duration * 0.9);

    osc.connect(oscGain);
    oscGain.connect(this.bus());
    osc.start(now);
    osc.stop(now + duration);

    // Body: a short sub under the crack. This is the part you feel rather than hear, and it is
    // what separates a gunshot from a click.
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(74 * pitchJitter, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.16);
    subGain.gain.setValueAtTime(vol * 0.5, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    sub.connect(subGain);
    subGain.connect(this.bus());
    sub.start(now);
    sub.stop(now + 0.18);

    // Send the crack into the room tail; the sub stays dry so it does not turn to mud.
    const room = this.room();
    if (room) {
      gain.connect(room);
      oscGain.connect(room);
    }
  }

  public playHit(crit: boolean, armored = false): void {
    if (!this.sfxAudible) return;
    // Skip rapid normal flesh taps so AR bursts stay clean gunfire rather than metallic chatter.
    if (!crit && !armored) return;
    if (!this.isOfflineRender) {
      const id = armored ? 'ls_hit_armor' : 'ls_hit_flesh';
      const played = hubAudio.playSfx(id, {
        pitchScale: crit ? 1.06 : 0.94,
        gainScale: armored ? 0.85 : 0.72,
      });
      if (played || hubAudio.hasBuffer(id)) return;
    }
    if (!this.ctx) return;
    const now = this.now();
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = crit ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(crit ? 920 : 320, now);
    osc.frequency.exponentialRampToValueAtTime(crit ? 1480 : 120, now + 0.055);
    gain.gain.setValueAtTime(crit ? 0.11 : 0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(this.bus());
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playZombieDeath(): void {
    if (!this.sfxAudible || this.isOfflineRender) return;
    hubAudio.playSfx('ls_zombie_death');
  }

  public playReload(finished: boolean): void {
    if (!this.sfxAudible || this.isOfflineRender) return;
    hubAudio.playSfx(finished ? 'ls_reload_done' : 'ls_reload_start');
  }

  public playUiClick(): void {
    if (!this.sfxAudible || this.isOfflineRender) return;
    if (!this.preloadStarted) this.unlock();
    hubAudio.playSfx('ls_ui_click');
  }

  public playClaimReward(): void {
    if (!this.sfxAudible || this.isOfflineRender) return;
    if (!this.ctx || !this.preloadStarted) {
      this.unlock();
    }
    if (hubAudio.playSfx('ls_claim_coins', { force: true })) return;
    if (this.preloadPromise) {
      void this.preloadPromise.then(() => {
        if (this.sfxAudible && hubAudio.hasBuffer('ls_claim_coins')) {
          hubAudio.playSfx('ls_claim_coins', { force: true });
        }
      });
      return;
    }
    if (this.ctx) {
      const now = this.now();
      [783.99, 1046.5].forEach((freq, idx) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        const t = now + idx * 0.065;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.08, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        osc.connect(gain);
        gain.connect(this.bus());
        osc.start(t);
        osc.stop(t + 0.15);
      });
      return;
    }
    hubAudio.playSfx('ls_ui_click', { pitchScale: 1.15 });
  }

  public playExplosion(): void {
    if (!this.sfxAudible) return;
    if (!this.isOfflineRender && (hubAudio.playSfx('ls_explosion') || hubAudio.hasBuffer('ls_explosion'))) return;
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.now();

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(60, now + 0.48);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.bus());
    src.start(now);
    src.stop(now + 0.52);

    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(95, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.42);
    subGain.gain.setValueAtTime(0.3, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    sub.connect(subGain);
    subGain.connect(this.bus());
    sub.start(now);
    sub.stop(now + 0.46);
  }

  public playGateBuff(positive: boolean): void {
    if (!this.sfxAudible) return;
    const id = positive ? 'ls_gate_good' : 'ls_gate_bad';
    if (!this.isOfflineRender && (hubAudio.playSfx(id) || hubAudio.hasBuffer(id))) return;
    if (!this.ctx) return;
    const now = this.now();
    const notes = positive ? [523.25, 659.25, 783.99] : [260, 185];
    notes.forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = positive ? 'triangle' : 'sawtooth';
      const t = now + i * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(this.bus());
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  public playUltimate(): void {
    if (!this.sfxAudible || !this.ctx) return;
    const now = this.now();
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.25);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.45);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(gain);
    gain.connect(this.bus());
    osc.start(now);
    osc.stop(now + 0.5);
  }

  public playVictory(): void {
    if (!this.sfxAudible || !this.ctx) return;
    const now = this.now();
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.09;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(this.bus());
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  private musicMode: 'none' | 'lobby' | 'combat' | 'boss' = 'none';
  private musicBed: string | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;

  public setMuted(val: boolean): void {
    const wasMuted = this.muted;
    this.muted = val;
    hubAudio.setMuted(val);
    if (!val && wasMuted) this.resumeAudio();
    if (val) {
      this.stopMusicLoop();
      hubAudio.stopAmbience();
    } else {
      this.startMusic();
    }
  }

  /** `bed` is the recorded loop to play under the mode; a game with its own music passes it. */
  public setMusicMode(
    mode: 'none' | 'lobby' | 'combat' | 'boss',
    bed: string | null = mode === 'combat' || mode === 'boss' ? 'ls_ambience_street' : null
  ): void {
    if (this.musicMode === mode && this.musicBed === bed) return;
    this.musicMode = mode;
    this.musicBed = bed;
    this.musicStep = 0;
    this.stopMusicLoop();
    if (!bed) hubAudio.stopAmbience();
    this.startMusic();
  }

  /** Plays the mode's bed, or the synth loop while the bed is not loaded. Safe to call again once it is. */
  public startMusic(): void {
    if (this.musicMode === 'none' || !this.musicAudible) return;
    if (this.musicBed && hubAudio.playAmbience(this.musicBed)) this.stopMusicLoop();
    else this.startMusicLoop();
  }

  /** Downloads a game's own music once, and starts it when it lands. Nothing is fetched while music is off. */
  public loadMusic(packId: string, manifest: AudioManifest): void {
    if (!this.musicAudible) return;
    hubAudio.registerPack(packId, manifest);
    void hubAudio.preloadPack(packId).then(() => this.startMusic());
  }

  /** A phone call or a switch to another app must not leave the game playing behind it. */
  public setPageHidden(hidden: boolean): void {
    hubAudio.setSuspended(hidden);
    if (hidden) void this.ctx?.suspend().catch(() => {});
    else if (!this.muted) void this.ctx?.resume().catch(() => {});
  }

  /** A game's own registered sound, behind the same switches as every other effect. */
  public playSfx(id: string, opts?: PlaySfxOptions): void {
    if (this.sfxAudible) hubAudio.playSfx(id, opts);
  }

  private stopMusicLoop(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private startMusicLoop(): void {
    this.stopMusicLoop();
    const stepMs = this.musicMode === 'boss' ? 165 : this.musicMode === 'combat' ? 210 : 340;
    const patterns: Record<'lobby' | 'combat' | 'boss', number[]> = {
      lobby: [220, 0, 261.63, 329.63, 293.66, 0, 261.63, 196],
      combat: [110, 110, 164.81, 130.81, 110, 146.83, 164.81, 196],
      boss: [98, 98, 146.83, 138.59, 98, 196, 185, 146.83],
    };
    this.musicTimer = window.setInterval(() => {
      if (!this.musicAudible || !this.ctx || this.ctx.state !== 'running' || this.musicMode === 'none') return;
      const notes = patterns[this.musicMode];
      const freq = notes[this.musicStep % notes.length];
      const step = this.musicStep++;
      if (!freq) return;
      const now = this.now();
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = this.musicMode === 'lobby' ? 'triangle' : 'sawtooth';
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(this.musicMode === 'boss' ? 620 : this.musicMode === 'combat' ? 480 : 700, now);
      osc.frequency.setValueAtTime(freq, now);
      const vol = this.musicMode === 'lobby' ? 0.022 : this.musicMode === 'boss' ? 0.042 : 0.032;
      const dur = stepMs / 1000 * 0.85;
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.bus());
      osc.start(now);
      osc.stop(now + dur + 0.02);

      // Subtle kick pulse on beat 0 & 4 during combat/boss
      if (this.musicMode !== 'lobby' && step % 4 === 0) {
        const kick = this.ctx.createOscillator();
        const kGain = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(110, now);
        kick.frequency.exponentialRampToValueAtTime(38, now + 0.11);
        kGain.gain.setValueAtTime(0.075, now);
        kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        kick.connect(kGain);
        kGain.connect(this.bus());
        kick.start(now);
        kick.stop(now + 0.13);
      }
    }, stepMs);
  }

  /**
   * Bounce a few seconds of the game's own sound design to a WAV so it can be listened to on a
   * phone. It runs the real methods above against an OfflineAudioContext, so what you hear is
   * what the game plays - the only thing that changes is where the clock comes from.
   */
  public async renderPreviewWav(seconds = 6): Promise<Blob | null> {
    const Offline = (window as unknown as { OfflineAudioContext?: typeof OfflineAudioContext }).OfflineAudioContext;
    if (!Offline) return null;
    const rate = 44100;
    const offline = new Offline(2, Math.floor(rate * seconds), rate);

    const prevCtx = this.ctx;
    const prevComp = this.comp;
    const prevSend = this.roomSend;
    const prevDelay = this.roomDelay;
    const prevNoise = this.noiseBuffer;
    const prevMuted = this.muted;

    this.ctx = offline as unknown as AudioContext;
    this.muted = false;
    this.isOfflineRender = true;
    this.buildBus();
    this.buildNoiseBuffer();

    const at = (t: number, fn: () => void) => {
      this.scheduleOffset = t;
      fn();
    };
    // A firefight, in order: a burst, a hit landing, a kill, then a gate pickup.
    for (let i = 0; i < 6; i++) at(0.15 + i * 0.11, () => this.playShot('ar'));
    at(0.95, () => this.playShot('shotgun'));
    at(1.05, () => this.playHit(false));
    at(1.35, () => this.playHit(true));
    at(1.75, () => this.playExplosion());
    at(2.6, () => this.playShot('ar'));
    at(2.72, () => this.playShot('ar'));
    at(2.84, () => this.playShot('ar'));
    at(3.1, () => this.playGateBuff(true));
    at(3.9, () => this.playShot('sniper'));
    at(4.4, () => this.playHit(true));
    this.scheduleOffset = 0;

    const buffer = await offline.startRendering();

    this.ctx = prevCtx;
    this.comp = prevComp;
    this.roomSend = prevSend;
    this.roomDelay = prevDelay;
    this.noiseBuffer = prevNoise;
    this.muted = prevMuted;
    this.isOfflineRender = false;

    return this.encodeWav(buffer);
  }

  private encodeWav(buffer: AudioBuffer): Blob {
    const channels = buffer.numberOfChannels;
    const frames = buffer.length;
    const bytes = 44 + frames * channels * 2;
    const view = new DataView(new ArrayBuffer(bytes));
    const ascii = (offset: number, text: string) => {
      for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
    };
    ascii(0, 'RIFF');
    view.setUint32(4, bytes - 8, true);
    ascii(8, 'WAVE');
    ascii(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, buffer.sampleRate, true);
    view.setUint32(28, buffer.sampleRate * channels * 2, true);
    view.setUint16(32, channels * 2, true);
    view.setUint16(34, 16, true);
    ascii(36, 'data');
    view.setUint32(40, frames * channels * 2, true);
    const data: Float32Array[] = [];
    for (let c = 0; c < channels; c++) data.push(buffer.getChannelData(c));
    let offset = 44;
    for (let i = 0; i < frames; i++) {
      for (let c = 0; c < channels; c++) {
        const sample = Math.max(-1, Math.min(1, data[c][i]));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      }
    }
    return new Blob([view], { type: 'audio/wav' });
  }

  public haptic(pattern: number | number[] = 12): void {
    if (!this.sfxAudible) return;
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore unsupported devices
      }
    }
  }
}

export const sound = new SoundEngine();

// The settings panel writes the switches; the engine follows without anyone having to remember to
// call it, so a toggle in the UI and a toggle in the engine cannot drift apart.
onAudioPrefsChange((prefs) => sound.applyAudioPrefs(prefs));
if (typeof document !== 'undefined') {
  document.addEventListener?.('visibilitychange', () => sound.setPageHidden(document.visibilityState === 'hidden'));
}
