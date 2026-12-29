import test from 'node:test';
import assert from 'node:assert/strict';

const { createReadCache } = await import('../src/shared/readCache.ts');

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

test('a second caller joins the read that is already in flight', async () => {
  const cache = createReadCache(30_000);
  const d = deferred();
  let loads = 0;
  const load = () => { loads += 1; return d.promise; };

  const warm = cache.read('board', load, 1_000);
  const tapped = cache.read('board', load, 1_400);
  d.resolve(['row']);
  assert.deepEqual(await warm, ['row']);
  assert.deepEqual(await tapped, ['row']);
  assert.equal(loads, 1, 'the tap must not start a second read of the same documents');
});

test('a settled read is reused inside the window and refreshed after it', async () => {
  const cache = createReadCache(30_000);
  let loads = 0;
  const load = async () => { loads += 1; return [loads]; };

  await cache.read('board', load, 0);
  await cache.read('board', load, 29_000);
  assert.equal(loads, 1, 'inside the window the settled read is reused');
  await cache.read('board', load, 31_000);
  assert.equal(loads, 2, 'after the window the board reads again');
});

test('a failure is not kept, so the next caller reads again', async () => {
  const cache = createReadCache(30_000);
  let loads = 0;
  const failing = async () => { loads += 1; throw new Error('offline'); };
  await assert.rejects(cache.read('board', failing, 0));
  const ok = await cache.read('board', async () => { loads += 1; return ['row']; }, 1_000);
  assert.deepEqual(ok, ['row']);
  assert.equal(loads, 2);
});

test('keys do not share a read', async () => {
  const cache = createReadCache(30_000);
  const a = await cache.read('endless', async () => ['endless'], 0);
  const b = await cache.read('stars', async () => ['stars'], 0);
  assert.deepEqual(a, ['endless']);
  assert.deepEqual(b, ['stars']);
});

/**
 * A write invalidates the read: after the player's own row changes, the cached board is stale for
 * them, and a run that ends inside the window would open the board on the score from before it.
 */
test('clearing every key drops the shared read for the next caller', async () => {
  const cache = createReadCache(30_000);
  let loads = 0;
  const load = async () => { loads += 1; return [loads]; };
  await cache.read('endless', load, 0);
  await cache.read('stars', load, 0);
  cache.clear();
  await cache.read('endless', load, 1);
  await cache.read('stars', load, 1);
  assert.equal(loads, 4, 'both keys must read again after a write');
});

test('clearing forces the next read', async () => {
  const cache = createReadCache(30_000);
  let loads = 0;
  const load = async () => { loads += 1; return [loads]; };
  await cache.read('board', load, 0);
  cache.clear('board');
  await cache.read('board', load, 1);
  assert.equal(loads, 2);
});
