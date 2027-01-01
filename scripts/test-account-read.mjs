import test from 'node:test';
import assert from 'node:assert/strict';
import { readSource } from './lib-repo-source.mjs';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectFirestoreEmulator, doc, getFirestore, onSnapshot, setLogLevel } from 'firebase/firestore';
import { loadTsGraph } from './lib-load-ts.mjs';

const { mod } = await loadTsGraph('../src/platform/accountDoc.ts');
const { ACCOUNT_UNREAD, accountDocListener, assertAccountRead } = mod;
const firebase = await readSource('src/firebase.ts');

const snap = (data, { fromCache = false } = {}) => ({
  exists: () => data !== null,
  data: () => data,
  metadata: { fromCache },
});
const listen = (path) => {
  const seen = [];
  return { seen, ...accountDocListener(path, (d) => seen.push(d), (e) => seen.push(e.message)) };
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
    stop = onSnapshot(doc(db, path), { includeMetadataChanges: true }, accountDocListener(path, resolve, resolve).next, resolve);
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
  next(snap({ gold: 100 }, { fromCache: true }));
  assert.deepEqual(seen, [ACCOUNT_UNREAD]);
  assert.throws(() => assertAccountRead('p/c'));
});

test('a change in metadata alone is not news', () => {
  const { seen, next } = listen('p/d');
  next(snap({ gold: 1 }));
  next(snap({ gold: 1 }, {}));
  next(snap({ gold: 1 }, { fromCache: true }));
  assert.equal(seen.length, 1);
});

test('a copy left from an earlier session does not open the account', () => {
  const { seen, next } = listen('p/e');
  next(snap({ gold: 100 }, { fromCache: true }));
  assert.deepEqual(seen, [ACCOUNT_UNREAD]);
  assert.throws(() => assertAccountRead('p/e'));
});

test('a purchase lowers the gold, and it stays lowered', () => {
  const { seen, next } = listen('p/f');
  next(snap({ gold: 1000, heroes: 1 }));
  next(snap({ gold: 400, heroes: 2 }));
  next(snap({ gold: 400, heroes: 2 }));
  assert.deepEqual(seen.at(-1), { gold: 400, heroes: 2 });
  assert.equal(seen.length, 2);
});

test('a game opening does not close what the hub already read, and signing out does', () => {
  const hub = listen('p/g');
  hub.next(snap({ gold: 1 }));
  const game = listen('p/g');
  assert.doesNotThrow(() => assertAccountRead('p/g'));
  game.stop();
  assert.doesNotThrow(() => assertAccountRead('p/g'));
  hub.stop();
  assert.throws(() => assertAccountRead('p/g'), 'the next sign-in has to read it again');
});

test('every function that writes an account profile is guarded, or is here with its reason', () => {
  const OTHER_GUARD = {
    grantLastStandGold: /runTransaction\(db,[\s\S]*tx\.get\(ref\)[\s\S]*tx\.set\(ref,/, // reads from the server itself
    adminResetPlayerProfile: /adminVerified/, // replaces the account on purpose
  };
  const functions = firebase.split(/\n(?=(?:export )?(?:async )?function )/).slice(1);
  const writers = functions.filter((f) => /(?:setDoc|updateDoc)\(\s*doc\(db, (?:'\w+Profiles'|collectionName),|tx\.set\(/.test(f));
  const names = writers.map((f) => /function (\w+)/.exec(f)[1]);
  assert.deepEqual(names.filter((n) => !/Leaderboard/.test(n)).sort(), [
    'adminResetPlayerProfile', 'grantLastStandGold', 'saveCasualProfileBase', 'saveCrownfallProfile',
    'saveHeroTowerProfile', 'savePlatformProfile', 'savePlayerProfile',
  ]);
  for (const [i, body] of writers.entries()) {
    if (/Leaderboard/.test(names[i])) continue;
    assert.match(body, OTHER_GUARD[names[i]] ?? /assertAccountRead\([\s\S]*setDoc\(/, names[i]);
  }
});
