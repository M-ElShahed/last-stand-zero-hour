import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadTsGraph } from './lib-load-ts.mjs';

const { mod: guest } = await loadTsGraph('../src/platform/guestStorage.ts');
const { saveGuestProfile, guestSaveMessage } = guest;
const screen = await readFile(new URL('../src/games/last-stand/LastStandGame.tsx', import.meta.url), 'utf8');

function storageThatThrows(err) {
  return {
    setItem() {
      throw err;
    },
    getItem: () => null,
    removeItem() {},
  };
}

test('a write that lands reports success', () => {
  const written = new Map();
  const storage = {
    setItem: (k, v) => written.set(k, v),
    getItem: () => null,
    removeItem: () => {},
  };
  const result = saveGuestProfile('key', { gold: 10 }, storage);
  assert.equal(result.ok, true);
  assert.equal(written.get('key'), JSON.stringify({ gold: 10 }));
});

test('a full device is reported as a failure, not swallowed', () => {
  const quota = Object.assign(new Error('full'), { name: 'QuotaExceededError' });
  const result = saveGuestProfile('key', { gold: 10 }, storageThatThrows(quota));
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'quota');
  // The legacy Firefox code for the same failure has to be recognised too, or it is reported as
  // something else and the player is told the wrong thing.
  assert.equal(saveGuestProfile('key', {}, storageThatThrows({ code: 1014 })).reason, 'quota');
  assert.equal(saveGuestProfile('key', {}, storageThatThrows({ code: 22 })).reason, 'quota');
});

test('blocked storage is a failure with its own reason', () => {
  assert.equal(saveGuestProfile('key', {}, null).reason, 'unavailable');
  assert.equal(saveGuestProfile('key', {}, storageThatThrows(new Error('denied'))).reason, 'unavailable');
});

test('the player is told which failure it was, in both languages', () => {
  const quotaAr = guestSaveMessage('quota', true);
  const quotaEn = guestSaveMessage('quota', false);
  const blockedEn = guestSaveMessage('unavailable', false);
  assert.match(quotaEn, /out of storage/i);
  assert.match(quotaAr, /التخزين/);
  assert.notEqual(quotaEn, blockedEn, 'a full device and blocked storage are different problems');
  for (const message of [quotaAr, quotaEn, blockedEn]) {
    assert.match(message, /reload/i, 'the player has to know what happens on reload');
  }
});

test('the screen reports a failed guest save instead of returning success', () => {
  assert.match(screen, /const guestSave = saveGuestProfile\(GUEST_KEY, next\);/, 'the guest write goes through the checked helper');
  assert.match(screen, /if \(!guestSave\.ok\) \{/, 'and a failure is handled, not ignored');
  const block = screen.slice(screen.indexOf('if (!guestSave.ok) {'));
  const body = block.slice(0, block.indexOf('return true;'));
  assert.match(body, /setSyncNotice\(guestSaveMessage\(guestSave\.reason/, 'the player is told');
  assert.match(body, /setProfile\(prev\)/, 'the profile is rolled back to what was actually saved');
  assert.match(body, /profileRef\.current = prev/, 'including the ref the rest of the screen reads');
  assert.match(body, /return false;/, 'and the caller is told the save did not happen');
  assert.ok(!/ignore storage quota/.test(screen), 'the swallow is gone');
});
