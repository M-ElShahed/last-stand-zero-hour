import test from 'node:test';
import assert from 'node:assert/strict';
import { readSource } from './lib-repo-source.mjs';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectFirestoreEmulator, doc, getFirestore, onSnapshot, setLogLevel } from 'firebase/firestore';
import { loadTsGraph } from './lib-load-ts.mjs';

const { mod } = await loadTsGraph('../src/platform/accountDoc.ts');
const { ACCOUNT_UNREAD, accountDocListener, assertAccountRead } = mod;
const firebase = await readSource('src/firebase.ts');

const snap = (data, { fromCache = false, hasPendingWrites = false } = {}) => ({
  exists: () => data !== null,
  data: () => data,
  metadata: { fromCache, hasPendingWrites },
});
const listen = (path) => {
  const seen = [];
  const next = accountDocListener(path, (d) => seen.push(d), (e) => seen.push(e.message));
  return { seen, next };
};

test('a server that cannot be reached is not a new player, through the real library', async () => {
  // The bug that shipped: this exact answer seeded the device's empty profile over the account.
  setLogLevel('silent');
  const app = initializeApp({ projectId: 'demo-offline', apiKey: 'x' }, 'offline');
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 9);
  const path = 'playerProfiles/offline';
  let stop = () => {};
  const answer = await new Promise((resolve) => {
    stop = onSnapshot(doc(db, path), { includeMetadataChanges: true }, accountDocListener(path, resolve, resolve), resolve);
  });
  stop();
  await deleteApp(app);
  assert.equal(answer?.message, ACCOUNT_UNREAD);
  assert.throws(() => assertAccountRead(path), /account-unread/, 'and nothing may be written over it');
});

test('the connection coming back delivers the real profile, and only then may it be saved', () => {
  const { seen, next } = listen('p/a');
  next(snap(null, { fromCache: true }));
  next(snap({ gold: 5000 }));
  assert.deepEqual(seen, [ACCOUNT_UNREAD, { gold: 5000 }]);
  assert.doesNotThrow(() => assertAccountRead('p/a'));
});

test('a player who really is new is still seeded, once the server says so', () => {
  const { seen, next } = listen('p/b');
  next(snap(null, { fromCache: true }));
  next(snap(null));
  assert.deepEqual(seen, [ACCOUNT_UNREAD, null]);
});

test('a write waiting on this device is not the account answering', () => {
  const { seen, next } = listen('p/c');
  next(snap({ gold: 100 }, { fromCache: true, hasPendingWrites: true }));
  assert.deepEqual(seen, [ACCOUNT_UNREAD]);
  assert.throws(() => assertAccountRead('p/c'));
});

test('a change in metadata alone is not news', () => {
  const { seen, next } = listen('p/d');
  next(snap({ gold: 1 }));
  next(snap({ gold: 1 }, { hasPendingWrites: true }));
  next(snap({ gold: 1 }, { fromCache: true }));
  assert.equal(seen.length, 1);
});

test('every game reads and writes its account profile through the guard', () => {
  const listeners = firebase.match(/return subscribeToOwnDoc</g) ?? [];
  assert.equal(listeners.length, 5, 'last stand, crownfall, platform, hero tower, and the three casual games');
  const saves = firebase.match(/assertAccountRead\(/g) ?? [];
  assert.equal(saves.length, 5, 'one before each profile write');
});
