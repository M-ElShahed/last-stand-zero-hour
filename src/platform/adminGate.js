/**
 * Who counts as the owner account, as one function.
 *
 * The admin surface used to be keyed off a hardcoded `ADMIN_EMAIL` that shipped in the public bundle,
 * which named the exact account an attacker would want. It is a UID now, held in the deploy
 * environment, and this is the one place that decides what a verified account has to satisfy.
 *
 * It is extracted rather than inlined in `server.js` for one reason: the check is only as good as its
 * rejection cases, and a comparison buried in an Express handler can only be tested by starting a
 * server and forging tokens. As a function, the cases that matter are three lines each - a
 * signed-out caller, a different UID, and a disabled account.
 *
 * Fails closed everywhere: no configured UID, no account, no UID on the account, or a disabled
 * account all mean not an admin.
 */

/**
 * @param {string} configuredUid the owner UID from the environment; empty means admin is off
 * @param {{ localId?: string; disabled?: boolean } | null | undefined} account the account Google
 *   returned for a validated ID token
 * @returns {boolean}
 */
export function isOwnerAccount(configuredUid, account) {
  const owner = String(configuredUid || '').trim();
  if (!owner) return false;
  if (!account || typeof account !== 'object') return false;
  if (account.disabled === true) return false;
  const uid = String(account.localId || '').trim();
  if (!uid) return false;
  return uid === owner;
}
