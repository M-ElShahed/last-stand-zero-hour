import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readSource, repoPath } from './lib-repo-source.mjs';

const { LAST_STAND_AUDIO_MANIFEST, LAST_STAND_MUSIC } = await import('../src/shared/audio/lastStandPack.ts');
const engine = await readSource('src/game/GameEngine.ts');
const WEAPONS = [...(await readSource('src/game/data.ts')).matchAll(/fireRate: ([\d.]+),[^}]*?soundType: '(\w+)'/g)].map(([, fireRate, soundType]) => ({ fireRate: +fireRate, soundType }));
const file = (url) => readFile(repoPath(`public${url.split('?')[0]}`));

const KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
/** Seconds in a constant-bitrate MPEG-1 layer III file. */
const seconds = (mp3) => (mp3.length * 8) / (KBPS[mp3[2] >> 4] * 1000);

test('every sound the game names is a file that ships', async () => {
  const all = { ...LAST_STAND_AUDIO_MANIFEST, ...LAST_STAND_MUSIC };
  for (const [id, entry] of Object.entries(all)) assert.ok((await file(entry.url)).length > 100, id);
  for (const [, id] of engine.matchAll(/'(ls_\w+)'/g)) assert.ok(all[id], id);
});

test('a gun file is one shot, short enough that automatic fire never runs out of voices', async () => {
  assert.equal(WEAPONS.length, 4);
  for (const weapon of WEAPONS) {
    const entry = LAST_STAND_AUDIO_MANIFEST[`ls_shot_${weapon.soundType}`];
    const length = seconds(await file(entry.url));
    assert.ok(length < 0.55, `${weapon.soundType} lasts ${length}`);
    assert.ok(length * weapon.fireRate <= entry.maxVoices, weapon.soundType);
  }
});

test('the lobby, the fight and the boss each have their own music, and it loops inside its file', async () => {
  const played = [...engine.matchAll(/setMusicMode\('(\w+)', '(ls_music_\w+)'\)/g)].map(([, mode, bed]) => `${mode}:${bed}`);
  assert.deepEqual([...new Set(played)].sort(), ['boss:ls_music_boss', 'combat:ls_music_combat', 'lobby:ls_music_lobby']);
  assert.equal(engine.match(/setMusicMode\(/g).length, played.length, 'no call falls back to the street wind');
  for (const [id, { url, loop }] of Object.entries(LAST_STAND_MUSIC)) {
    assert.ok(loop[0] > 0.05 && loop[1] < seconds(await file(url)) - 0.05, id);
  }
});

test('the music is a separate download, so other games do not pay for it', () => {
  for (const id of Object.keys(LAST_STAND_MUSIC)) assert.ok(!(id in LAST_STAND_AUDIO_MANIFEST), id);
});
