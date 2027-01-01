import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// A tiny localStorage and window, set before the module is imported: audioPrefs reads storage once
// at import time, the same way it does in the browser.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
globalThis.window = new EventTarget();

const audio = await import('../src/game/audioPrefs.ts');
const model = await import('../src/games/last-stand/settingsModel.ts');
const soundSrc = await readFile(new URL('../src/game/sound.ts', import.meta.url), 'utf8');
const game = await readFile(new URL('../src/games/last-stand/LastStandGame.tsx', import.meta.url), 'utf8');
const modal = await readFile(new URL('../src/games/last-stand/SettingsModal.tsx', import.meta.url), 'utf8');
const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const langPrefs = await import('../src/platform/languagePrefs.ts');

test('every channel starts on: a player who never opened settings hears the game', () => {
  audio.resetAudioPrefs();
  const prefs = audio.getAudioPrefs();
  assert.deepEqual(prefs, { master: true, music: true, sfx: true });
});

test('a switch persists and survives a reload', async () => {
  audio.resetAudioPrefs();
  audio.toggleAudioChannel('music');
  assert.equal(audio.getAudioPrefs().music, false);
  const stored = JSON.parse(store.get('ls-audio-prefs'));
  assert.equal(stored.music, false, 'the choice must be written to storage');
  assert.equal(stored.sfx, true, 'turning one channel off must not touch the others');
});

test('a malformed stored record never silences a channel', () => {
  store.set('ls-audio-prefs', '{not json');
  audio.resetAudioPrefs();
  store.set('ls-audio-prefs', JSON.stringify({ music: false }));
  const fresh = audio.getAudioPrefs();
  assert.equal(fresh.master, true);
  assert.equal(fresh.sfx, true);
  audio.resetAudioPrefs();
});

test('the engine follows the switches by itself', () => {
  assert.match(soundSrc, /onAudioPrefsChange\(\(prefs\) => sound\.applyAudioPrefs\(prefs\)\)/);
  assert.match(soundSrc, /private get musicAudible\(\): boolean \{[\s\S]{0,260}this\.prefs\.music;/);
  assert.match(soundSrc, /private get sfxAudible\(\): boolean \{[\s\S]{0,260}this\.prefs\.sfx;/);
  // A channel gate that only reads the master mute would ignore its own switch.
  const sfxGuards = [...soundSrc.matchAll(/public (play\w+)\([^)]*\): void \{\n\s*if \(([^\n]+)\) return;/g)];
  assert.ok(sfxGuards.length >= 8, `expected the sound effects to be gated, found ${sfxGuards.length}`);
  for (const [, name, guard] of sfxGuards) {
    assert.match(guard, /sfxAudible/, `${name} ignores the effects switch: ${guard}`);
  }
});

test('one gear opens one panel, and the old separate buttons are gone', () => {
  assert.equal((game.match(/onClick=\{\(\) => setShowSettings\(true\)\}/g) || []).length, 2, 'lobby gear and pause menu');
  assert.doesNotMatch(game, /onClick=\{toggleMute\}/, 'the separate mute button is replaced by the panel');
  assert.doesNotMatch(game, /onClick=\{\(\) => setLang\(isAr \? 'en' : 'ar'\)\}/, 'the separate language button is replaced');
  assert.match(game, /<Settings size=\{16\} \/>/, 'the gear must be the settings icon');
  assert.match(game, /setGraphicsTier\(tier\);[\s\S]{0,120}engineRef\.current\?\.applyGraphicsTier\(\)/, 'a tier change has to reach the engine');
});

test('both languages carry the whole panel, not just the title', () => {
  for (const lang of model.LANGUAGES) {
    const copy = model.settingsCopy(lang);
    for (const key of ['title', 'close', 'audio', 'master', 'music', 'sfx', 'language', 'arabic', 'english', 'graphics', 'on', 'off']) {
      assert.ok(copy[key] && copy[key].length > 0, `${lang} is missing ${key}`);
    }
    for (const channel of model.AUDIO_CHANNELS) {
      assert.ok(model.channelLabel(channel, lang).length > 0, `${lang} has no label for ${channel}`);
    }
    for (const tier of model.GRAPHICS_TIERS) {
      assert.ok(model.tierLabel(tier, lang).length > 0, `${lang} has no label for ${tier}`);
    }
  }
  assert.equal(model.otherLanguage('ar'), 'en');
  assert.equal(model.otherLanguage('en'), 'ar');
});

test('the panel adds no lobby styling of its own', () => {
  const classes = new Set();
  for (const m of modal.matchAll(/className="([^"]+)"/g)) {
    for (const token of m[1].split(/\s+/)) if (token) classes.add(token);
  }
  assert.ok(classes.size >= 3, 'the panel should be built from the existing shell');
  for (const token of classes) {
    assert.match(css, new RegExp(`\\.${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`), `${token} is not in styles.css: the panel must not add lobby styling`);
  }
  assert.match(modal, /dir=\{lang === 'ar' \? 'rtl' : 'ltr'\}/, 'the panel has to follow the language direction');
});

test('the panel opens above the pause menu, not behind it', () => {
  // Both are .modal-backdrop, so source order decides the stacking: the panel has to be drawn after
  // the pause menu, or pressing Settings during a run opens a panel nobody can click.
  const pause = game.indexOf('{/* PAUSE MODAL */}');
  const panel = game.indexOf('<SettingsModal');
  assert.ok(pause > -1 && panel > -1, 'both must exist');
  assert.ok(panel > pause, 'SettingsModal is drawn before the pause menu and will be covered by it');
  assert.match(
    game,
    /inCombat && paused && !lastResult && !showSettings/,
    'the pause menu has to step aside while the panel is open'
  );
});

test('the language survives a reload', () => {
  langPrefs.storeLang('ar');
  assert.equal(store.get('ls-lang'), 'ar');
  assert.equal(langPrefs.readStoredLang('en'), 'ar');
  store.set('ls-lang', 'nonsense');
  assert.equal(langPrefs.readStoredLang('en'), 'en', 'an unknown stored value must fall back, not crash');
  assert.match(app, /useState<Lang>\(\(\) => readStoredLang\(\)\)/, 'the app has to read the stored language');
  assert.match(app, /storeLang\(lang\)/, 'and write every change back');
});

test('the master switch counts even when it comes from storage', () => {
  assert.match(soundSrc, /private get musicAudible\(\): boolean \{[\s\S]{0,220}this\.prefs\.master/, 'music ignores a stored master=false');
  assert.match(soundSrc, /private get sfxAudible\(\): boolean \{[\s\S]{0,220}this\.prefs\.master/, 'effects ignore a stored master=false');
  assert.match(soundSrc, /public muted = hubAudio\.getPrefs\(\)\.muted \|\| !getAudioPrefs\(\)\.master/);
});

test('the audio row stays on one line at 360 in both languages', () => {
  assert.match(modal, /whiteSpace: 'nowrap'/, 'a wrapping label pushes the middle button out of line');
  assert.doesNotMatch(
    modal,
    /\{channelLabel\(channel, lang\)\}: \{on \? copy\.on/,
    'spelling the state into the label doubles its width; aria-pressed and the active fill carry it'
  );
  for (const lang of model.LANGUAGES) {
    for (const channel of model.AUDIO_CHANNELS) {
      const label = model.channelLabel(channel, lang);
      assert.ok(label.length <= 10, `${lang} label "${label}" is too long for three buttons at 360`);
    }
  }
});

test('the light-effects switch exists in both languages and reaches the running engine', async () => {
  const { SETTINGS_COPY } = await import('../src/games/last-stand/settingsModel.ts');
  for (const lang of ['ar', 'en']) {
    assert.ok(SETTINGS_COPY[lang].postFx && SETTINGS_COPY[lang].postFx.length > 2, `${lang} names the switch`);
  }
  const modal = await readFile(new URL('../src/games/last-stand/SettingsModal.tsx', import.meta.url), 'utf8');
  assert.match(modal, /onClick=\{\(\) => onPostFx\(!postFx\)\}/, 'the row toggles the preference');
  const game = await readFile(new URL('../src/games/last-stand/LastStandGame.tsx', import.meta.url), 'utf8');
  assert.match(game, /setPostFxPreference\(on\);/, 'the choice is stored, not just held in React state');
  const settings = await readFile(new URL('../src/platform/graphicsSettings.ts', import.meta.url), 'utf8');
  assert.match(settings, /return raw === null \? null : raw === '1';/, 'unset is its own state: the tier decides until the player says otherwise');
  assert.match(settings, /export function getPostFxChoice\(\): boolean \| null/, 'and the switch can tell a choice from a default');
  assert.match(settings, /dispatchEvent\(new CustomEvent\(POSTFX_CHANGE_EVENT/, 'the running engine is told');
});

test('the tier is decided by hardware, not by how wide the window is', async () => {
  const settings = await readFile(new URL('../src/platform/graphicsSettings.ts', import.meta.url), 'utf8');
  const detect = settings.slice(settings.indexOf('export function detectGraphicsTier'), settings.indexOf('export function getGraphicsTier'));
  assert.doesNotMatch(detect, /narrow =|!narrow/, 'a phone in portrait is not excluded from the high tier');
  assert.match(detect, /if \(cores >= 8 && memory >= 6 && dpr >= 2\) return 'high';/, 'cores, memory and dpr decide it');
  assert.match(detect, /if \(cores <= 4 \|\| memory <= 2\) return 'low';/, 'and the low floor is unchanged');
});
