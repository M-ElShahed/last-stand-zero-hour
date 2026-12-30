import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

/**
 * The gate, over HTTP, on a server with no owner configured.
 *
 * Zaki's note on #113: every refusal test called `isOwnerAccount` directly, and the only evidence
 * that the gate was wired to a route was a regex over `server.js`. That is the shape this whole day
 * has been about - the unit is right and nobody proved the call site. So this starts the real server,
 * with no ADMIN_UID, and asks the two endpoints that matter.
 *
 * It needs no Firebase and no real token: with no owner configured the answer is false before any
 * lookup, and with a garbage token the lookup fails closed.
 */

const serverPath = fileURLToPath(new URL('../server.js', import.meta.url));

/** A port the kernel says is free, rather than a random one that may be somebody else's. */
const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;

async function startServer() {
  const env = { ...process.env, PORT: String(PORT) };
  delete env.ADMIN_UID;
  const child = spawn(process.execPath, [serverPath], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (buf) => (output += String(buf)));
  child.stderr.on('data', (buf) => (output += String(buf)));

  const started = Date.now();
  while (Date.now() - started < 25000) {
    if (output.includes('Server listening')) return { child, output: () => output };
    if (child.exitCode !== null) throw new Error(`the server exited before listening:\n${output}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  child.kill();
  throw new Error(`the server did not start within 25s:\n${output}`);
}

test('a server with no owner configured refuses admin over HTTP', async (t) => {
  const { child, output } = await startServer();
  t.after(() => child.kill());

  assert.match(output(), /\[admin\] ADMIN_UID is not set/, 'and it says so at boot rather than in silence');

  const me = await fetch(`${BASE}/api/admin/me`);
  assert.equal(me.status, 200);
  assert.deepEqual(await me.json(), { isAdmin: false }, 'no token is not an admin');

  const forged = await fetch(`${BASE}/api/admin/me`, { headers: { Authorization: 'Bearer not-a-real-token' } });
  assert.deepEqual(await forged.json(), { isAdmin: false }, 'a forged token is not an admin');

  const basic = await fetch(`${BASE}/api/admin/me`, {
    headers: { Authorization: 'Basic ' + Buffer.from('owner:owner').toString('base64') },
  });
  assert.deepEqual(await basic.json(), { isAdmin: false }, 'and neither is a Basic header');

  const summary = await fetch(`${BASE}/api/telemetry/summary`);
  assert.equal(summary.status, 200);
  const body = await summary.json();
  assert.equal(typeof body.liveNow, 'number', 'the counters themselves are public');
  for (const field of ['guestCrashes', 'guestBugs', 'gameplay', 'gameplayDropped']) {
    assert.equal(field in body, false, `${field} is admin-only and must not be in a public response`);
  }

  const adminSummary = await fetch(`${BASE}/api/telemetry/summary`, {
    headers: { Authorization: 'Bearer not-a-real-token' },
  });
  const adminBody = await adminSummary.json();
  assert.equal('guestCrashes' in adminBody, false, 'and a forged token must not unlock the details either');
});
