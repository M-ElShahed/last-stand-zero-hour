import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isOwnerAccount } from '../src/platform/adminGate.js';

/**
 * The admin gate, tested from the side that matters: rejection.
 *
 * The admin surface used to be keyed off a hardcoded `ADMIN_EMAIL` in the public bundle. It is a UID
 * in the deploy environment now, and the decision lives in `isOwnerAccount`. A test that only proves
 * the owner gets in proves nothing about an admin check - the bug that opens one is always a case
 * that should have been refused and was not.
 *
 * So the owner case is one assertion and the refusals are the rest: a signed-out caller, a different
 * UID, a disabled account, an account with no UID at all, and a server with no owner configured.
 */

const OWNER_UID = 'cvkMK0qNNHVh5txQNqObw3pcgkE2';
const source = await readFile(new URL('../server.js', import.meta.url), 'utf8');

test('the owner account is an admin', () => {
  assert.equal(isOwnerAccount(OWNER_UID, { localId: OWNER_UID }), true);
});

test('a different signed-in account is not', () => {
  assert.equal(isOwnerAccount(OWNER_UID, { localId: 'cvkMK0qNNHVh5txQNqObw3pcgkE3' }), false);
  assert.equal(isOwnerAccount(OWNER_UID, { localId: '' }), false);
});

test('a signed-out caller is not, in every shape the server can see it', () => {
  // The server calls this with whatever Google returned for the bearer token. No token means the
  // lookup never happens and the account is null; a token Google rejects yields no account either.
  assert.equal(isOwnerAccount(OWNER_UID, null), false);
  assert.equal(isOwnerAccount(OWNER_UID, undefined), false);
  assert.equal(isOwnerAccount(OWNER_UID, {}), false);
});

test('a disabled account is not, even with the owner UID', () => {
  assert.equal(isOwnerAccount(OWNER_UID, { localId: OWNER_UID, disabled: true }), false);
});

test('an unconfigured owner UID means nobody is an admin, and the account is never read', () => {
  // Zaki's note: this test used to pass whether or not the `if (!owner) return false;` guard existed,
  // because the guards below it already make an empty-empty match impossible. It claimed to prove a
  // condition it could not see. So it now proves the guard by its effect: with no owner configured the
  // account must not be touched at all, and an account whose uid can only be read by throwing is the
  // cheapest way to observe that. Delete the guard and this throws instead of returning false.
  const tripwire = {
    get localId() {
      throw new Error('the account must not be read when no owner is configured');
    },
  };
  assert.equal(isOwnerAccount('', tripwire), false, 'the guard returns before the account is touched');
  assert.equal(isOwnerAccount(undefined, tripwire), false);
  assert.equal(isOwnerAccount('   ', tripwire), false);
  assert.equal(isOwnerAccount('', { localId: OWNER_UID }), false);
  assert.equal(isOwnerAccount('', { localId: '' }), false);
});

test('whitespace around the configured UID does not open the gate to a padded UID', () => {
  assert.equal(isOwnerAccount(` ${OWNER_UID} `, { localId: OWNER_UID }), true, 'the env value is trimmed');
  assert.equal(isOwnerAccount(OWNER_UID, { localId: ` ${OWNER_UID}` }), true, 'and so is the account uid');
});

test('the admin verdict expires, and the window is bounded', () => {
  // The verdict is cached per token. That is a real window - a token that was an admin stays one for
  // up to five minutes after the account is disabled - and it is documented where it is defined. What
  // this test holds is the bound: a cache that never expires, or one that grows to an hour, is a
  // different security property than the one that was reviewed.
  const match = source.match(/const ADMIN_CHECK_TTL_MS = (\d+) \* 60_000;/);
  assert.ok(match, 'the TTL is a named constant, not a number buried in the comparison');
  const minutes = Number(match[1]);
  assert.ok(minutes > 0, 'a zero TTL would mean a Google round trip per request');
  assert.ok(minutes <= 5, `the verdict is trusted for ${minutes} minutes, longer than the reviewed window`);
  assert.match(source, /expiresAt: now \+ ADMIN_CHECK_TTL_MS/, 'and the entry is stamped with it');
  assert.match(source, /if \(cached && cached\.expiresAt > now\) return cached\.isAdmin;/, 'and expired entries are not reused');
  assert.match(source, /How long a verified-admin verdict is trusted/, 'the window is documented where it lives');
});

test('the server uses this function rather than its own comparison', () => {
  assert.match(
    source,
    /import \{ isOwnerAccount \} from '\.\/src\/platform\/adminGate\.js';/,
    'the server must import the tested function'
  );
  assert.match(source, /isAdmin = isOwnerAccount\(ADMIN_UID, account\);/, 'and decide with it');
  assert.doesNotMatch(source, /uid === ADMIN_UID/, 'the inline comparison must be gone, not shadowed');
});

test('the owner UID is configuration, not a literal in the client bundle', () => {
  // The reason the email was removed: an address in source ships to every browser. A UID is not a
  // secret, but the deploy environment is still the right place for it, and the server has to say so
  // loudly when it is missing.
  assert.match(source, /const ADMIN_UID = String\(process\.env\.ADMIN_UID \|\| ''\)\.trim\(\);/, 'the UID comes from the environment');
  assert.match(source, /\[admin\] ADMIN_UID is not set/, 'and a server without it says so at boot');
  assert.doesNotMatch(source, /@gmail\.com/, 'no address may appear in the server source');
});
