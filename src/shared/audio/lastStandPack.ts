import type { AudioManifest } from './HubAudioEngine';

export const LAST_STAND_AUDIO_PACK_ID = 'last-stand';

export type LastStandSfxId =
  | 'ls_shot_ar'
  | 'ls_shot_smg'
  | 'ls_shot_shotgun'
  | 'ls_shot_sniper'
  | 'ls_reload_start'
  | 'ls_reload_done'
  | 'ls_hit_flesh'
  | 'ls_hit_armor'
  | 'ls_zombie_death'
  | 'ls_explosion'
  | 'ls_gate_good'
  | 'ls_gate_bad'
  | 'ls_ui_click'
  | 'ls_ambience_street';

export const LAST_STAND_AUDIO_MANIFEST: AudioManifest = {
  ls_shot_ar: {
    url: '/audio/last-stand/shot_ar.wav',
    baseGain: 0.55,
    minPitch: 0.94,
    maxPitch: 1.06,
    cooldownMs: 42,
    maxVoices: 4,
  },
  ls_shot_smg: {
    url: '/audio/last-stand/shot_smg.wav',
    baseGain: 0.48,
    minPitch: 0.93,
    maxPitch: 1.08,
    cooldownMs: 36,
    maxVoices: 4,
  },
  ls_shot_shotgun: {
    url: '/audio/last-stand/shot_shotgun.wav',
    baseGain: 0.72,
    minPitch: 0.94,
    maxPitch: 1.04,
    cooldownMs: 120,
    maxVoices: 3,
  },
  ls_shot_sniper: {
    url: '/audio/last-stand/shot_sniper.wav',
    baseGain: 0.78,
    minPitch: 0.97,
    maxPitch: 1.03,
    cooldownMs: 140,
    maxVoices: 2,
  },
  ls_reload_start: {
    url: '/audio/last-stand/reload_start.wav',
    baseGain: 0.62,
    minPitch: 0.98,
    maxPitch: 1.02,
    cooldownMs: 120,
    maxVoices: 1,
  },
  ls_reload_done: {
    url: '/audio/last-stand/reload_done.wav',
    baseGain: 0.68,
    minPitch: 0.98,
    maxPitch: 1.02,
    cooldownMs: 120,
    maxVoices: 1,
  },
    ls_hit_flesh: {
    url: '/audio/last-stand/hit_flesh.wav',
    baseGain: 0.34,
    minPitch: 0.92,
    maxPitch: 1.06,
    cooldownMs: 70,
    maxVoices: 3,
  },
  ls_hit_armor: {
    url: '/audio/last-stand/hit_armor.wav',
    baseGain: 0.44,
    minPitch: 0.92,
    maxPitch: 1.06,
    cooldownMs: 75,
    maxVoices: 2,
  },
  ls_zombie_death: {
    url: '/audio/last-stand/zombie_death.wav',
    baseGain: 0.46,
    minPitch: 0.88,
    maxPitch: 1.06,
    cooldownMs: 110,
    maxVoices: 2,
  },
  ls_explosion: {
    url: '/audio/last-stand/explosion.wav',
    baseGain: 0.88,
    minPitch: 0.9,
    maxPitch: 1.05,
    cooldownMs: 90,
    maxVoices: 3,
  },
  ls_gate_good: {
    url: '/audio/last-stand/gate_good.wav',
    baseGain: 0.55,
    minPitch: 0.99,
    maxPitch: 1.03,
    cooldownMs: 120,
    maxVoices: 2,
  },
  ls_gate_bad: {
    url: '/audio/last-stand/gate_bad.wav',
    baseGain: 0.55,
    minPitch: 0.96,
    maxPitch: 1.02,
    cooldownMs: 120,
    maxVoices: 2,
  },
  ls_ui_click: {
    url: '/audio/last-stand/ui_click.wav',
    baseGain: 0.45,
    minPitch: 0.98,
    maxPitch: 1.04,
    cooldownMs: 40,
    maxVoices: 2,
  },
  ls_ambience_street: {
    url: '/audio/last-stand/ambience_street.wav',
    baseGain: 0.28,
    minPitch: 1,
    maxPitch: 1,
    cooldownMs: 200,
    maxVoices: 1,
  },
};
