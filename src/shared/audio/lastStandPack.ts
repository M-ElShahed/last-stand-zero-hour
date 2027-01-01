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
  | 'ls_claim_coins'
  | 'ls_ambience_street'
  | 'ls_player_hurt'
  | 'ls_zombie_growl'
  | 'ls_boss_roar'
  | 'ls_ultimate'
  | 'ls_victory'
  | 'ls_defeat';

export const LAST_STAND_AUDIO_MANIFEST: AudioManifest = {
  ls_shot_ar: {
    url: '/audio/last-stand/shot_ar.mp3?v=2',
    baseGain: 0.56,
    minPitch: 0.94,
    maxPitch: 1.06,
    cooldownMs: 42,
    maxVoices: 4,
  },
  ls_shot_smg: {
    url: '/audio/last-stand/shot_smg.mp3?v=2',
    baseGain: 0.5,
    minPitch: 0.93,
    maxPitch: 1.08,
    cooldownMs: 36,
    maxVoices: 4,
  },
  ls_shot_shotgun: {
    url: '/audio/last-stand/shot_shotgun.mp3?v=2',
    baseGain: 0.76,
    minPitch: 0.94,
    maxPitch: 1.04,
    cooldownMs: 120,
    maxVoices: 3,
  },
  ls_shot_sniper: {
    url: '/audio/last-stand/shot_sniper.mp3?v=2',
    baseGain: 0.82,
    minPitch: 0.97,
    maxPitch: 1.03,
    cooldownMs: 140,
    maxVoices: 2,
  },
  ls_reload_start: {
    url: '/audio/last-stand/reload_start.mp3',
    baseGain: 0.65,
    minPitch: 0.98,
    maxPitch: 1.02,
    cooldownMs: 120,
    maxVoices: 1,
  },
  ls_reload_done: {
    url: '/audio/last-stand/reload_done.mp3',
    baseGain: 0.7,
    minPitch: 0.98,
    maxPitch: 1.02,
    cooldownMs: 120,
    maxVoices: 1,
  },
  ls_hit_flesh: {
    url: '/audio/last-stand/hit_flesh.mp3',
    baseGain: 0.42,
    minPitch: 0.92,
    maxPitch: 1.06,
    cooldownMs: 70,
    maxVoices: 3,
  },
  ls_hit_armor: {
    url: '/audio/last-stand/hit_armor.mp3',
    baseGain: 0.5,
    minPitch: 0.92,
    maxPitch: 1.06,
    cooldownMs: 75,
    maxVoices: 2,
  },
  ls_zombie_death: {
    url: '/audio/last-stand/zombie_death.wav?v=2',
    baseGain: 0.62,
    minPitch: 0.9,
    maxPitch: 1.06,
    cooldownMs: 120,
    maxVoices: 2,
  },
  ls_explosion: {
    url: '/audio/last-stand/explosion.mp3',
    baseGain: 0.88,
    minPitch: 0.9,
    maxPitch: 1.05,
    cooldownMs: 90,
    maxVoices: 3,
  },
  ls_gate_good: {
    url: '/audio/last-stand/gate_good.mp3',
    baseGain: 0.62,
    minPitch: 0.98,
    maxPitch: 1.04,
    cooldownMs: 120,
    maxVoices: 2,
  },
  ls_gate_bad: {
    url: '/audio/last-stand/gate_bad.mp3',
    baseGain: 0.58,
    minPitch: 0.96,
    maxPitch: 1.02,
    cooldownMs: 120,
    maxVoices: 2,
  },
  ls_ui_click: {
    url: '/audio/last-stand/ui_click.mp3',
    baseGain: 0.5,
    minPitch: 0.98,
    maxPitch: 1.04,
    cooldownMs: 40,
    maxVoices: 2,
  },
  ls_claim_coins: {
    url: '/audio/last-stand/claim_coins.mp3',
    baseGain: 0.72,
    minPitch: 0.98,
    maxPitch: 1.04,
    cooldownMs: 80,
    maxVoices: 2,
  },
  ls_player_hurt: {
    url: '/audio/last-stand/player_hurt.mp3',
    baseGain: 0.5,
    minPitch: 0.92,
    maxPitch: 1.02,
    cooldownMs: 260,
    maxVoices: 1,
  },
  ls_zombie_growl: {
    url: '/audio/last-stand/zombie_growl.mp3',
    baseGain: 0.3,
    minPitch: 0.78,
    maxPitch: 1.05,
    cooldownMs: 2600,
    maxVoices: 1,
  },
  ls_boss_roar: {
    url: '/audio/last-stand/boss_roar.mp3',
    baseGain: 0.8,
    minPitch: 0.96,
    maxPitch: 1.02,
    cooldownMs: 900,
    maxVoices: 1,
  },
  ls_ultimate: {
    url: '/audio/last-stand/ultimate.mp3',
    baseGain: 0.75,
    minPitch: 0.98,
    maxPitch: 1.02,
    cooldownMs: 300,
    maxVoices: 1,
  },
  ls_victory: {
    url: '/audio/last-stand/victory.mp3',
    baseGain: 0.7,
    minPitch: 1,
    maxPitch: 1,
    cooldownMs: 500,
    maxVoices: 1,
  },
  ls_defeat: {
    url: '/audio/last-stand/defeat.mp3',
    baseGain: 0.7,
    minPitch: 1,
    maxPitch: 1,
    cooldownMs: 500,
    maxVoices: 1,
  },
  ls_ambience_street: {
    url: '/audio/last-stand/ambience_street.mp3',
    baseGain: 0.28,
    minPitch: 1,
    maxPitch: 1,
    cooldownMs: 200,
    maxVoices: 1,
  },
};

/** Its own pack, so that only a player who opens Last Stand downloads the music. */
export const LAST_STAND_MUSIC: AudioManifest = {
  ls_music_lobby: { url: '/audio/last-stand/music_lobby.mp3', baseGain: 0.6, loop: [0.12, 40.121] },
  ls_music_combat: { url: '/audio/last-stand/music_combat.mp3', baseGain: 0.45, loop: [0.12, 34.002] },
  ls_music_boss: { url: '/audio/last-stand/music_boss.mp3', baseGain: 0.6, loop: [0.12, 41.262857] },
};
