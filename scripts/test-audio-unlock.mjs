import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

/**
 * A session that starts muted never builds an AudioContext, because unlock() returns early while
 * muted. Turning the master back on from the settings panel therefore has to open the context, not
 * merely un-mute the graph - otherwise the sound only comes back on the next reload.
 *
 * This drives the real SoundEngine with a stub Hub and a stub AudioContext, so it is the engine's
 * behaviour being tested, not the shape of the AudioContext prototype.
 */
const makeCtx = () => {
  const created = { contexts: 0, resumed: 0, buffers: 0, oscillators: 0 };
  class FakeCtx {
    constructor() {
      created.contexts += 1;
      this.state = 'running';
      this.sampleRate = 48000;
      this.currentTime = 0;
      this.destination = {};
    }
    createBuffer(_c, length) {
      created.buffers += 1;
      return { getChannelData: () => new Float32Array(length) };
    }
    createDynamicsCompressor() {
      return {
        threshold: { value: 0 },
        knee: { value: 0 },
        ratio: { value: 0 },
        attack: { value: 0 },
        release: { value: 0 },
        connect: () => {},
      };
    }
    createGain() {
      return {
        gain: {
          value: 0,
          setValueAtTime: () => {},
          setTargetAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
          linearRampToValueAtTime: () => {},
          cancelScheduledValues: () => {},
        },
        connect: () => {},
      };
    }
    createDelay() {
      return { delayTime: { value: 0, setValueAtTime: () => {} }, connect: () => {} };
    }
    createBiquadFilter() {
      return {
        type: '',
        frequency: { value: 0, setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
        Q: { value: 0 },
        connect: () => {},
      };
    }
    createBufferSource() {
      created.buffers += 1;
      return { buffer: null, connect: () => {}, start: () => {}, stop: () => {} };
    }
    createOscillator() {
      created.oscillators += 1;
      return {
        type: '',
        frequency: {
          value: 0,
          setValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
          linearRampToValueAtTime: () => {},
        },
        connect: () => {},
        start: () => {},
        stop: () => {},
      };
    }
    resume() {
      created.resumed += 1;
      this.state = 'running';
      return Promise.resolve();
    }
  }
  return { FakeCtx, created };
};

const loadSound = async (initialMuted, initialMaster) => {
  const calls = { unlock: 0, setMuted: [] };
  const { FakeCtx, created } = makeCtx();
  globalThis.window = { AudioContext: FakeCtx, setTimeout: () => 0, clearTimeout: () => {} };

  const hubStub = `
export const LAST_STAND_AUDIO_PACK_ID = 'test-pack';
export const LAST_STAND_AUDIO_MANIFEST = {};
export const hubAudio = {
  getPrefs: () => ({ muted: ${initialMuted} }),
  setMuted: (v) => globalThis.__calls.setMuted.push(v),
  registerPack: () => {},
  unlock: () => { globalThis.__calls.unlock += 1; },
  preloadPack: async () => 0,
  playAmbience: () => false,
  stopAmbience: () => {},
  playSfx: () => false,
  hasBuffer: () => false,
};
`;
  const prefsStub = `
export const getAudioPrefs = () => ({ master: ${initialMaster}, music: true, sfx: true });
export const onAudioPrefsChange = () => () => {};
`;
  globalThis.__calls = calls;
  const url = (src) => `data:text/javascript;base64,${Buffer.from(src).toString('base64')}`;
  let src = await readFile(new URL('../src/game/sound.ts', import.meta.url), 'utf8');
  src = src.replace(/['"]\.\.\/shared\/audio['"]/, JSON.stringify(url(hubStub)));
  src = src.replace(/['"]\.\/audioPrefs['"]/, JSON.stringify(url(prefsStub)));
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  const mod = await import(url(out));
  return { sound: mod.sound, calls, created };
};

test('a session that starts muted builds no audio context', async () => {
  const { sound, calls, created } = await loadSound(true, true);
  sound.unlock();
  assert.equal(created.contexts, 0, 'a muted session must not open the audio context');
  assert.equal(calls.unlock, 0);
});

test('turning the master on mid-session opens the context and can play', async () => {
  const { sound, calls, created } = await loadSound(true, true);
  sound.unlock();
  assert.equal(created.contexts, 0);

  sound.setMuted(false);
  assert.equal(calls.unlock, 1, 'un-muting has to ask the Hub to unlock too');
  assert.equal(created.contexts, 1, 'un-muting has to build the context, not only un-mute the graph');

  sound.playShot('ar');
  assert.ok(created.buffers > 0, 'after un-muting, a shot has to reach the audio graph');
});

test('a stored master=false is the same case as starting muted', async () => {
  const { sound, created, calls } = await loadSound(false, false);
  assert.equal(sound.muted, true, 'a stored master=false must start the engine muted');
  sound.unlock();
  assert.equal(created.contexts, 0);

  // The settings panel writes the switches; the engine follows through the subscription.
  sound.applyAudioPrefs({ master: true, music: true, sfx: true });
  assert.equal(calls.unlock, 1);
  assert.equal(created.contexts, 1, 're-enabling the master from storage has to open the context');
});
