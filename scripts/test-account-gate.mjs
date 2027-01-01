/**
 * The account gate, pinned where it cannot be exercised at runtime.
 *
 * `grantLastStandGold`, `adminResetPlayerProfile` and the four other collections' writers talk to
 * Firestore directly, so no unit test can call them here. What can be pinned is that the gate is
 * still in the code, in the right place: before the write, inside the function that writes. These
 * assertions fail if someone deletes a guard, which is exactly how the hole opened the first time.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const firebase = await readFile(new URL('../src/firebase.ts', import.meta.url), 'utf8');
const component = await readFile(new URL('../src/games/last-stand/LastStandGame.tsx', import.meta.url), 'utf8');

function bodyOf(source, name) {
  const candidates = [
    `export async function ${name}(`,
    `export function ${name}(`,
    `async function ${name}(`,
    `function ${name}(`,
    `export function ${name}<`,
    `function ${name}<`,
  ];
  const found = candidates.map((c) => source.indexOf(c)).filter((i) => i >= 0);
  assert.ok(found.length > 0, `${name} must exist`);
  const at = Math.min(...found);
  // Up to the next top-level export, which is the end of this function for this file's layout.
  const rest = source.slice(at);
  const nextExport = rest.indexOf('\nexport ', 10);
  return nextExport > 0 ? rest.slice(0, nextExport) : rest;
}

const WRITERS = [
  ['savePlayerProfile', 'playerProfiles'],
  ['savePlatformProfile', 'platformProfiles'],
  ['saveHeroTowerProfile', 'heroTowerProfiles'],
  ['saveCrownfallProfile', 'crownfallProfiles'],
  ['saveCasualProfileBase', null],
];

for (const [name, collection] of WRITERS) {
  test(`${name} refuses to write before its document was read from the server`, () => {
    const body = bodyOf(firebase, name);
    assert.match(body, /isAccountReadConfirmed\(/, `${name} must check the gate`);
    assert.match(body, /UnconfirmedProfileWriteError/, `${name} must refuse, not silently continue`);
    if (collection) assert.ok(body.includes(`'${collection}'`), `${name} must check its own collection`);
    const guardAt = body.search(/isAccountReadConfirmed\(/);
    const writeAt = body.search(/setDoc\(|runTransaction\(/);
    assert.ok(guardAt >= 0 && writeAt > guardAt, 'the guard must come before the write');
  });
}

test('grantLastStandGold is behind the gate and adds inside the transaction', () => {
  const body = bodyOf(firebase, 'grantLastStandGold');
  assert.match(body, /isAccountReadConfirmed\(/, 'the Hub can credit gold, so it needs the gate');
  assert.match(body, /applyGoldGrant\(/, 'the balance must be computed inside the transaction');
  assert.ok(body.search(/isAccountReadConfirmed\(/) < body.search(/runTransaction\(/), 'gate first');
});

test('adminResetPlayerProfile passes the gate too', () => {
  const body = bodyOf(firebase, 'adminResetPlayerProfile');
  assert.match(body, /isAccountReadConfirmed\(/, 'a reset is still a write to the account document');
});

test('every profile listener asks for metadata changes', () => {
  // Without includeMetadataChanges, a server confirmation that changes only metadata never reaches
  // the callback, so the gate would never open for a new account.
  const listeners = ['subscribeToPlayerProfile', 'subscribeToPlatformProfile', 'subscribeToHeroTowerProfile', 'subscribeToCrownfallProfile', 'subscribeToCasualProfile'];
  for (const name of listeners) {
    const body = bodyOf(firebase, name);
    assert.match(body, /includeMetadataChanges:\s*true/, `${name} must pass includeMetadataChanges`);
    assert.match(body, /noteServerRead\(/, `${name} must open the gate on a server snapshot`);
  }
});

test('a cached snapshot never opens the gate', () => {
  const body = bodyOf(firebase, 'noteServerRead');
  assert.match(body, /fromCache/, 'the decision must be made on metadata.fromCache');
  assert.ok(!/fromCache\s*===?\s*true[^\n]*setAccountReadConfirmed/.test(body), 'a cached read must not confirm');
});

test('the run-end path keeps a run whose save was refused', () => {
  // The player is told the run will sync, so the run has to exist somewhere until it does.
  assert.match(component, /unsettledRunsRef/, 'a refused run must be queued');
  assert.match(component, /runDeltaFrom\(/, 'and queued as a delta, not as a whole device profile');
  assert.match(component, /applyRunDelta\(/, 'and applied to the confirmed profile when it lands');
});

test('signing out forgets every confirmed read', () => {
  assert.match(component, /forgetAccountReads\(\)/, 'a sign-out must close the gate for the next account');
});
