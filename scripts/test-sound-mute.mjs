import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

/**
 * `SoundEngine.muted` and the Hub's audio preference are two copies of one setting: the engine
 * starts from `hubAudio.getPrefs().muted` and `setMuted` writes both. Nothing tested that they stay
 * in step, so a change to either side could leave a player who muted the Hub hearing the game, or a
 * player who muted the game still muted in the Hub after unmuting here.
 *
 * `src/game/sound.ts` imports the Hub's audio object, so the module is loaded with that import
 * replaced by a stub that records what it was told.
 */
const loadSound = async (initialMuted) => {
  const calls = { setMuted: [], registerPack: [], unlock: 0, stopAmbience: 0 };
  // A JSON round trip cannot carry functions, so the stub is written as source.
  const stubSource = `
export const LAST_STAND_AUDIO_PACK_ID = 'test-pack';
export const LAST_STAND_AUDIO_MANIFEST = {};
export const hubAudio = {
  getPrefs: () => ({ muted: ${initialMuted} }),
  setMuted: (v) => globalThis.__soundMuteCalls.setMuted.push(v),
  registerPack: (...a) => globalThis.__soundMuteCalls.registerPack.push(a),
  unlock: () => { globalThis.__soundMuteCalls.unlock += 1; },
  preloadPack: async () => 0,
  playAmbience: () => true,
  stopAmbience: () => { globalThis.__soundMuteCalls.stopAmbience += 1; },
  playSfx: () => true,
  hasBuffer: () => false,
};
`;
  globalThis.__soundMuteCalls = calls;
  const stubDataUrl = `data:text/javascript;base64,${Buffer.from(stubSource).toString('base64')}`;
  // The engine also reads the three audio switches from ./audioPrefs. This test is about the master
  // mute staying in step with the Hub, so the switches are stubbed open here and covered by
  // scripts/test-settings.mjs.
  const prefsStub = `
export const getAudioPrefs = () => ({ master: true, music: true, sfx: true });
export const onAudioPrefsChange = () => () => {};
`;
  const prefsDataUrl = `data:text/javascript;base64,${Buffer.from(prefsStub).toString('base64')}`;
  let src = await readFile(new URL('../src/game/sound.ts', import.meta.url), 'utf8');
  src = src.replace(/['"]\.\.\/shared\/audio['"]/, JSON.stringify(stubDataUrl));
  src = src.replace(/['"]\.\/audioPrefs['"]/, JSON.stringify(prefsDataUrl));
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  const mod = await import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
  return { sound: mod.sound, calls };
};

test('the engine starts muted when the Hub is muted, and unmuted when it is not', async () => {
  const muted = await loadSound(true);
  assert.equal(muted.sound.muted, true, 'a player who muted the Hub must not hear the game');

  const unmuted = await loadSound(false);
  assert.equal(unmuted.sound.muted, false, 'and a player who did not mute must hear it');
});

test('setMuted writes through to the Hub in both directions', async () => {
  const { sound, calls } = await loadSound(false);
  sound.setMuted(true);
  assert.equal(sound.muted, true);
  assert.deepEqual(calls.setMuted, [true], 'muting the game must mute the Hub too');

  sound.setMuted(false);
  assert.equal(sound.muted, false);
  assert.deepEqual(calls.setMuted, [true, false], 'and unmuting must unmute it');
});

test('unlock pushes the current setting to the Hub before it plays anything', async () => {
  const { sound, calls } = await loadSound(true);
  sound.unlock();
  assert.deepEqual(calls.setMuted, [true], 'a muted engine must tell the Hub it is muted');
  assert.equal(calls.unlock, 0, 'and must not unlock an audio context it is not going to use');
});
