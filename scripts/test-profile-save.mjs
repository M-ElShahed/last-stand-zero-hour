import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadTsGraph } from './lib-load-ts.mjs';

const { mod: profileSave } = await loadTsGraph('../src/platform/profileSave.ts');
const { mod: gateModule } = await loadTsGraph('../src/platform/profileWriteGate.ts');
const { setAccountReadConfirmed, accountReadKey } = gateModule;
const KEY = accountReadKey('playerProfiles', 'user-1');
const setProfileReadConfirmed = (v) => (v ? setAccountReadConfirmed(typeof v === 'string' ? accountReadKey('playerProfiles', v) : v) : gateModule.resetAccountReadConfirmation());
// The gate is closed until a server-confirmed read lands; these cases are about the save decision
// once it is open. The closed cases come last and close it explicitly.
setProfileReadConfirmed('user-1');
const { mod: queueModule } = await loadTsGraph('../src/platform/saveQueue.ts');
const { runProfileSave } = profileSave;
const { createSerialQueue } = queueModule;
const screen = await readFile(new URL('../src/games/last-stand/LastStandGame.tsx', import.meta.url), 'utf8');

const ok = () => ({ ok: true });
const quota = () => ({ ok: false, reason: 'quota' });

test('a cloud write that fails is a failed save, through the real path', async () => {
  // The mutation this catches is the one that shipped: making the save report success when the
  // account write threw.
  let cached = 0;
  const outcome = await runProfileSave({
    ownerId: 'user-1',
    readKey: KEY,
    writeGuest: ok,
    writeCloud: async () => {
      throw new Error('firestore unavailable');
    },
    cacheAccount: () => {
      cached++;
    },
  });
  assert.equal(outcome.ok, false);
  assert.equal(outcome.reason, 'cloud');
  assert.equal(cached, 0, 'the cache must not be written when the account write failed');
  assert.ok(outcome.error instanceof Error);
});

test('the cache is written only after the account write lands', async () => {
  const order = [];
  const outcome = await runProfileSave({
    ownerId: 'user-1',
    readKey: KEY,
    writeGuest: ok,
    writeCloud: async () => {
      order.push('cloud');
    },
    cacheAccount: () => order.push('cache'),
  });
  assert.equal(outcome.ok, true);
  assert.deepEqual(order, ['cloud', 'cache']);
});

test('a guest write that fails is a failed save with the storage reason', async () => {
  const outcome = await runProfileSave({ ownerId: null, writeGuest: quota, writeCloud: async () => {} });
  assert.equal(outcome.ok, false);
  assert.equal(outcome.reason, 'quota');
});

test('a guest save never touches the account writer', async () => {
  let cloud = 0;
  const outcome = await runProfileSave({
    ownerId: null,
    writeGuest: ok,
    writeCloud: async () => {
      cloud++;
    },
  });
  assert.equal(outcome.ok, true);
  assert.equal(cloud, 0);
});

test('a run record that fails does not turn a saved profile into a failed save', async () => {
  const outcome = await runProfileSave({
    ownerId: 'user-1',
    readKey: KEY,
    writeGuest: ok,
    writeCloud: async () => {},
    recordRun: async () => {
      throw new Error('run history');
    },
  });
  assert.equal(outcome.ok, true, 'the profile did save');
  assert.equal(outcome.runRecordFailed, true);
});

test('the queue runs tasks in order, one at a time', async () => {
  const queue = createSerialQueue();
  const seen = [];
  const slow = queue.run(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
    seen.push('first');
  });
  const second = queue.run(async () => {
    seen.push('second');
  });
  await Promise.all([slow, second]);
  assert.deepEqual(seen, ['first', 'second']);
});

test('a task that throws does not close the queue for the session', async () => {
  const errors = [];
  const queue = createSerialQueue((error) => errors.push(error));
  await queue.run(async () => {
    throw new Error('boom');
  });
  let ran = false;
  await queue.run(async () => {
    ran = true;
  });
  assert.equal(ran, true, 'the next save has to run after a failed one');
  assert.equal(errors.length, 1);
  assert.equal(queue.size(), 0);
});

test('the screen saves through the tested decision and queues purchases on the guarded queue', () => {
  assert.match(screen, /await runProfileSave\(\{/, 'persistProfile has to go through runProfileSave');
  assert.match(screen, /writeGuest: \(\) => saveGuestProfile\(GUEST_KEY, next\)/, 'with the checked guest writer');
  assert.match(screen, /if \(outcome\.ok\) return true;/, 'and has to act on the outcome');
  assert.match(screen, /createSerialQueue\(/, 'the purchase queue has to be the guarded one');
  assert.match(screen, /queue: purchaseQueueRef\.current/, 'purchases go through the queue, inside the tested flow');
  assert.ok(
    !/purchaseQueueRef\.current = purchaseQueueRef\.current\.then/.test(screen),
    'a bare promise chain would close for the session on one throw'
  );
});


test('nothing is written before a server-confirmed read has landed', async () => {
  // The mutation this catches: dropping the gate check, so a cached snapshot or a failed read can
  // still write the device copy over the account.
  setProfileReadConfirmed(null);
  let cloud = 0;
  let guest = 0;
  let cached = 0;
  const outcome = await runProfileSave({
    ownerId: 'user-1',
    readKey: KEY,
    writeGuest: () => {
      guest++;
      return ok();
    },
    writeCloud: async () => {
      cloud++;
    },
    cacheAccount: () => {
      cached++;
    },
  });
  setProfileReadConfirmed('user-1');
  assert.equal(outcome.ok, false);
  assert.equal(outcome.reason, 'unconfirmed');
  assert.equal(cloud, 0, 'the account write must not run before a confirmed read');
  assert.equal(cached, 0, 'and the device must not be told it landed');
  assert.equal(guest, 0, 'the account path never writes the guest store');
});

test('a guest save does not need the gate: the device is the only store', async () => {
  setProfileReadConfirmed(null);
  const outcome = await runProfileSave({ ownerId: null, writeGuest: ok, writeCloud: async () => {} });
  setProfileReadConfirmed('user-1');
  assert.equal(outcome.ok, true);
});


test('one account\'s confirmed read does not license another account\'s write', () => {
  // The mutation this catches: a single module-level boolean, so after account A confirms a read,
  // account B's writes pass before B's own read has landed.
  gateModule.resetAccountReadConfirmation();
  setAccountReadConfirmed(accountReadKey('playerProfiles', 'user-A'));
  assert.equal(gateModule.isAccountReadConfirmed(accountReadKey('playerProfiles', 'user-A')), true);
  assert.equal(gateModule.isAccountReadConfirmed(accountReadKey('playerProfiles', 'user-B')), false);
  gateModule.resetAccountReadConfirmation();
});

test('a confirmed read of one collection does not license another collection', () => {
  gateModule.resetAccountReadConfirmation();
  setAccountReadConfirmed(accountReadKey('playerProfiles', 'user-A'));
  assert.equal(gateModule.isAccountReadConfirmed(accountReadKey('crownfallProfiles', 'user-A')), false);
  gateModule.resetAccountReadConfirmation();
});

test('signing out closes the gate again', async () => {
  setProfileReadConfirmed('user-1');
  gateModule.forgetAccountReads();
  let cloud = 0;
  const outcome = await runProfileSave({ ownerId: 'user-1', readKey: KEY, writeGuest: ok, writeCloud: async () => { cloud++; } });
  assert.equal(outcome.ok, false);
  assert.equal(outcome.reason, 'unconfirmed');
  assert.equal(cloud, 0);
  setProfileReadConfirmed('user-1');
});
