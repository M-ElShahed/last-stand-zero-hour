import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { createAntiCheatEngine, VALID_GAME_IDS } from '../server/antiCheat.js';

function createTestKeyPair() {
  return crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
}

function signJwt(payload, privateKeyPem, kid = 'kid-test-1') {
  const header = { alg: 'RS256', typ: 'JWT', kid };
  const h = Buffer.from(JSON.stringify(header)).toString('base64url');
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${h}.${p}`);
  signer.end();
  const sig = signer.sign(privateKeyPem).toString('base64url');
  return `${h}.${p}.${sig}`;
}

test('valid run sessions pass plausibility checks for all 6 games and issue verifiable receipts', () => {
  let clock = 1_700_000_000_000;
  const ac = createAntiCheatEngine({ secret: 'unit-test-secret', nowFn: () => clock });

  for (const gameId of VALID_GAME_IDS) {
    const start = ac.startRunSession({ gameId, mode: 'campaign', stage: 1, uid: 'u1', ip: '1.1.1.1' });
    assert.equal(start.ok, true, `start failed for ${gameId}`);
    clock += 30_000;

    const verify = ac.verifyRunResult({
      runId: start.runId,
      gameId,
      mode: 'campaign',
      stage: 1,
      stats: { kills: 5, starsEarned: 3, rewardEarned: 120, xpGain: 90, wave: 1, victory: true },
      uid: 'u1',
      ip: '1.1.1.1',
    });
    assert.equal(verify.accepted, true, `verify rejected valid run for ${gameId}: ${verify.flags}`);
    assert.ok(verify.receipt);
    const decoded = ac.verifyReceipt(verify.receipt);
    assert.equal(decoded.uid, 'u1');
    assert.equal(decoded.gameId, gameId);
  }
});

test('replay attempts, owner mismatches, and missing sessions are blocked', () => {
  let clock = 1_700_000_000_000;
  const ac = createAntiCheatEngine({ secret: 'unit-test-secret', nowFn: () => clock });

  const missing = ac.verifyRunResult({ runId: 'fake', gameId: 'last-stand', stage: 1, uid: 'u1' });
  assert.equal(missing.accepted, false);
  assert.ok(missing.flags.includes('missing_session'));

  const s1 = ac.startRunSession({ gameId: 'last-stand', mode: 'campaign', stage: 1, uid: 'u1' });
  clock += 10_000;

  const wrongOwner = ac.verifyRunResult({
    runId: s1.runId,
    gameId: 'last-stand',
    stage: 1,
    stats: { victory: true, starsEarned: 1 },
    uid: 'attacker',
  });
  assert.equal(wrongOwner.accepted, false);
  assert.ok(wrongOwner.flags.includes('owner_mismatch'));

  const first = ac.verifyRunResult({
    runId: s1.runId,
    gameId: 'last-stand',
    stage: 1,
    stats: { victory: true, starsEarned: 2, kills: 10, rewardEarned: 80, xpGain: 50 },
    uid: 'u1',
  });
  assert.equal(first.accepted, true);

  const replay = ac.verifyRunResult({
    runId: s1.runId,
    gameId: 'last-stand',
    stage: 1,
    stats: { victory: true, starsEarned: 2, kills: 10, rewardEarned: 80, xpGain: 50 },
    uid: 'u1',
  });
  assert.equal(replay.accepted, false);
  assert.ok(replay.flags.includes('replay_attempt'));
});

test('speedhacks, impossible rewards, stars without victory, and implausible kill rates are rejected', () => {
  let clock = 1_700_000_000_000;
  const ac = createAntiCheatEngine({ secret: 'unit-test-secret', nowFn: () => clock });

  const s = ac.startRunSession({ gameId: 'last-stand', mode: 'campaign', stage: 2, uid: 'u1' });
  clock += 500; // 0.5s instant win cheat

  const res = ac.verifyRunResult({
    runId: s.runId,
    gameId: 'last-stand',
    stage: 2,
    stats: { victory: true, starsEarned: 6, kills: 9999, rewardEarned: 999999, xpGain: 99999, wave: 999 },
    uid: 'u1',
  });
  assert.equal(res.accepted, false);
  assert.equal(res.status, 422);
  assert.ok(res.flags.includes('duration_too_short'));
  assert.ok(res.flags.includes('invalid_stars'));
  assert.ok(res.flags.includes('reward_out_of_bounds'));
  assert.ok(res.flags.includes('xp_out_of_bounds'));
  assert.ok(res.flags.includes('kills_over_cap'));
  assert.ok(res.flags.includes('wave_out_of_bounds'));

  const s2 = ac.startRunSession({ gameId: 'pull-the-pin', mode: 'campaign', stage: 30, uid: 'u1' });
  assert.equal(s2.ok, true, 'Pull The Pin stage 30 should be allowed');
  clock += 5000;
  const starsFail = ac.verifyRunResult({
    runId: s2.runId,
    gameId: 'pull-the-pin',
    stage: 30,
    stats: { victory: false, starsEarned: 3 },
    uid: 'u1',
  });
  assert.equal(starsFail.accepted, false);
  assert.ok(starsFail.flags.includes('stars_without_victory'));
});

test('tampered receipts are rejected', () => {
  const ac = createAntiCheatEngine({ secret: 'unit-test-secret' });
  const s = ac.startRunSession({ gameId: 'bridge-sniper', mode: 'campaign', stage: 1, uid: 'u1' });
  assert.equal(s.ok, true);
  assert.equal(ac.verifyReceipt('not-a-receipt'), null);
  assert.equal(ac.verifyReceipt('eyJ2IjoxfQ.deadbeef'), null);
});

test('Firebase RS256 ID token verification validates signature, issuer, audience, and expiry', async () => {
  const { publicKey, privateKey } = createTestKeyPair();
  const projectId = 'macro-ruler-3lhpf';
  const nowSec = Math.floor(Date.now() / 1000);
  const ac = createAntiCheatEngine({
    projectId,
    fetchFn: async () => ({
      ok: true,
      headers: { get: () => 'max-age=3600' },
      json: async () => ({ 'kid-test-1': publicKey }),
    }),
  });

  const validJwt = signJwt(
    {
      iss: `https://securetoken.google.com/${projectId}`,
      aud: projectId,
      sub: 'user_abc_123',
      name: 'Commander',
      iat: nowSec - 10,
      exp: nowSec + 3600,
    },
    privateKey
  );
  const decoded = await ac.verifyFirebaseIdToken(validJwt);
  assert.equal(decoded.uid, 'user_abc_123');
  assert.equal(decoded.name, 'Commander');

  const expiredJwt = signJwt(
    {
      iss: `https://securetoken.google.com/${projectId}`,
      aud: projectId,
      sub: 'user_abc_123',
      iat: nowSec - 7200,
      exp: nowSec - 3600,
    },
    privateKey
  );
  await assert.rejects(() => ac.verifyFirebaseIdToken(expiredJwt), /expired/i);

  const wrongAudJwt = signJwt(
    {
      iss: `https://securetoken.google.com/${projectId}`,
      aud: 'other-project',
      sub: 'user_abc_123',
      iat: nowSec - 10,
      exp: nowSec + 3600,
    },
    privateKey
  );
  await assert.rejects(() => ac.verifyFirebaseIdToken(wrongAudJwt), /audience/i);
});

test('rate limiter blocks excessive run session creation bursts', () => {
  const ac = createAntiCheatEngine({ nowFn: () => 1_700_000_000_000 });
  let blocked = false;
  for (let i = 0; i < 40; i++) {
    const r = ac.startRunSession({ gameId: 'crowd-clash', mode: 'campaign', stage: 1, ip: '9.9.9.9' });
    if (!r.ok && r.status === 429) {
      blocked = true;
      break;
    }
  }
  assert.equal(blocked, true);
});

test('a run survives the instance that started it', async () => {
  // Cloud Run recycles containers. The run map lives in memory, so an honest run used to fail
  // with missing_session the moment the instance changed. The signed session token is what makes
  // that restart survivable.
  const secret = 'test-secret-cold-start';
  const first = createAntiCheatEngine({ secret, fetchFn: async () => ({ ok: false }) });
  const started = first.startRunSession({ gameId: 'last-stand', mode: 'campaign', stage: 1, uid: 'u1' });
  assert.equal(started.ok, true);
  assert.ok(started.sessionToken, 'the session must come back with a token');

  const second = createAntiCheatEngine({ secret, fetchFn: async () => ({ ok: false }) });
  const verified = second.verifyRunResult({
    runId: started.runId,
    sessionToken: started.sessionToken,
    gameId: 'last-stand',
    mode: 'campaign',
    stage: 1,
    stats: { kills: 20, starsEarned: 3, rewardEarned: 120, xpGain: 40, wave: 1, elapsedMs: 60_000, victory: true },
    uid: 'u1',
  });
  assert.notEqual(verified.status, 403, 'a restarted instance must not reject an honest run');
  assert.equal(verified.ok, true);

  // The same token replayed against that instance is still caught.
  const replay = second.verifyRunResult({
    runId: started.runId,
    sessionToken: started.sessionToken,
    gameId: 'last-stand',
    mode: 'campaign',
    stage: 1,
    stats: { kills: 20, starsEarned: 3, rewardEarned: 120, xpGain: 40, wave: 1, elapsedMs: 60_000, victory: true },
    uid: 'u1',
  });
  assert.equal(replay.status, 409);
  assert.deepEqual(replay.flags, ['replay_attempt']);
});

test('a token that was tampered with, or belongs to another player, is refused', () => {
  const secret = 'test-secret-tamper';
  const engine = createAntiCheatEngine({ secret, fetchFn: async () => ({ ok: false }) });
  const started = engine.startRunSession({ gameId: 'last-stand', mode: 'campaign', stage: 3, uid: 'u1' });
  const other = createAntiCheatEngine({ secret: 'different-secret', fetchFn: async () => ({ ok: false }) });

  const wrongSecret = other.verifyRunResult({
    runId: started.runId, sessionToken: started.sessionToken,
    gameId: 'last-stand', mode: 'campaign', stage: 3, stats: {}, uid: 'u1',
  });
  assert.equal(wrongSecret.status, 403, 'a token signed with another secret is not a session');

  const tampered = `${started.sessionToken.split('.')[0]}.${'0'.repeat(64)}`;
  const badSig = other.verifyRunResult({
    runId: started.runId, sessionToken: tampered,
    gameId: 'last-stand', mode: 'campaign', stage: 3, stats: {}, uid: 'u1',
  });
  assert.equal(badSig.status, 403);

  // Same secret, different player: the token is valid but belongs to someone else.
  const fresh = createAntiCheatEngine({ secret, fetchFn: async () => ({ ok: false }) });
  const someoneElse = fresh.verifyRunResult({
    runId: started.runId, sessionToken: started.sessionToken,
    gameId: 'last-stand', mode: 'campaign', stage: 3, stats: {}, uid: 'u2',
  });
  assert.equal(someoneElse.status, 403);
  assert.deepEqual(someoneElse.flags, ['owner_mismatch']);
});

test('an expired session token is refused, and the clock is the only thing that changed', () => {
  const secret = 'test-secret-expiry';
  let now = 1_700_000_000_000;
  const engine = createAntiCheatEngine({ secret, nowFn: () => now, fetchFn: async () => ({ ok: false }) });
  const started = engine.startRunSession({ gameId: 'last-stand', mode: 'campaign', stage: 2, uid: 'u1' });

  // Same secret, same token, a clock past the 45-minute session TTL.
  const later = createAntiCheatEngine({
    secret,
    nowFn: () => now + 46 * 60 * 1000,
    fetchFn: async () => ({ ok: false }),
  });
  const expired = later.verifyRunResult({
    runId: started.runId,
    sessionToken: started.sessionToken,
    gameId: 'last-stand',
    mode: 'campaign',
    stage: 2,
    stats: {},
    uid: 'u1',
  });
  assert.equal(expired.status, 403);
  assert.deepEqual(expired.flags, ['missing_session']);
});

test('an endless run verifies against its session stage, not the wave it reached', () => {
  // The engine reports the wave as stageNumber in endless mode. Verifying with that number made
  // every endless run a session_mismatch, which reads as cheating in the flags.
  const engine = createAntiCheatEngine({ secret: 'test-secret-endless', fetchFn: async () => ({ ok: false }) });
  const started = engine.startRunSession({ gameId: 'last-stand', mode: 'run', stage: 1, uid: 'u1' });
  assert.equal(started.ok, true);

  const asWave = engine.verifyRunResult({
    runId: started.runId,
    sessionToken: started.sessionToken,
    gameId: 'last-stand',
    mode: 'run',
    stage: 4,
    stats: { kills: 40, starsEarned: 0, rewardEarned: 300, xpGain: 60, wave: 4, elapsedMs: 120_000, victory: false },
    uid: 'u1',
  });
  assert.equal(asWave.status, 400, 'this is the bug the client used to hit');
  assert.deepEqual(asWave.flags, ['session_mismatch']);

  const fresh = createAntiCheatEngine({ secret: 'test-secret-endless', fetchFn: async () => ({ ok: false }) });
  const again = fresh.startRunSession({ gameId: 'last-stand', mode: 'run', stage: 1, uid: 'u1' });
  const correct = fresh.verifyRunResult({
    runId: again.runId,
    sessionToken: again.sessionToken,
    gameId: 'last-stand',
    mode: 'run',
    stage: 1,
    stats: { kills: 40, starsEarned: 0, rewardEarned: 300, xpGain: 60, wave: 4, elapsedMs: 120_000, victory: false },
    uid: 'u1',
  });
  // The claim is that the session stage is what gets compared: any plausibility verdict is fine
  // here, a session_mismatch is not.
  assert.notEqual(correct.status, 400);
  assert.equal(correct.flags.includes('session_mismatch'), false);
});
