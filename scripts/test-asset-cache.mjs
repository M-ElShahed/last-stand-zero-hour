import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadAssetCacheWithMocks() {
  const source = await readFile(new URL('../src/platform/assetCache.ts', import.meta.url), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);
}

const sampleManifest = {
  version: 'vtest123',
  generatedAt: '2026-12-27T00:00:00.000Z',
  totalBytes: 300,
  eagerBytes: 100,
  lazyBytes: 200,
  coreBytes: 100,
  assets: [
    { path: '/models/soldier.glb', url: '/models/soldier.glb?v=1', hash: '1', bytes: 100, core: true, lazy: false },
    { path: '/models/crownfall/Mage.glb', url: '/models/crownfall/Mage.glb?v=2', hash: '2', bytes: 200, core: false, lazy: true },
  ],
};

function installCacheGlobals(fetchCounts) {
  const stored = new Map();
  globalThis.window = {};
  globalThis.caches = {
    async open() {
      return {
        async match(key) {
          return stored.get(key) || undefined;
        },
        async put(key, res) {
          stored.set(key, res);
        },
      };
    },
  };
  globalThis.fetch = async (url) => {
    const key = String(url);
    fetchCounts.set(key, (fetchCounts.get(key) || 0) + 1);
    if (key.includes('/asset-manifest.json')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return sampleManifest;
        },
      };
    }
    await new Promise((r) => setTimeout(r, 15));
    const payload = new Uint8Array(key.includes('Mage.glb') ? 200 : 100);
    return {
      ok: true,
      status: 200,
      body: {
        getReader() {
          let sent = false;
          return {
            async read() {
              if (sent) return { done: true, value: undefined };
              sent = true;
              return { done: false, value: payload };
            },
          };
        },
      },
    };
  };
  return stored;
}

test('concurrent preloadPack calls share one download without repeating files after Back navigation', async () => {
  const fetchCounts = new Map();
  const stored = installCacheGlobals(fetchCounts);
  const mod = await loadAssetCacheWithMocks();

  const eventsA = [];
  const eventsB = [];
  const [resA, resB] = await Promise.all([
    mod.preloadAssetPack((p) => eventsA.push(p)),
    mod.preloadAssetPack((p) => eventsB.push(p)),
  ]);

  assert.equal(resA.totalFiles, 1);
  assert.equal(resB.totalFiles, 1);
  assert.equal(fetchCounts.get('/models/soldier.glb?v=1'), 1, 'eager model must be fetched once despite 2 callers');
  assert.equal(fetchCounts.get('/models/crownfall/Mage.glb?v=2'), undefined, 'lazy Crownfall assets stay untouched');
  assert.equal(stored.has('/models/soldier.glb'), true);
  assert.equal(mod.isPackMarkedReady({ kind: 'eager' }), true);
  assert.ok(eventsA.length >= 1 && eventsB.length >= 1, 'both UI callers receive progress events');
  assert.equal(await mod.isAssetPackCached(), true);
});

test('preloadLazyGroup caches Crownfall lazy models independently of Last Stand', async () => {
  const fetchCounts = new Map();
  const stored = installCacheGlobals(fetchCounts);
  const mod = await loadAssetCacheWithMocks();

  assert.equal(await mod.isLazyGroupCached('/models/crownfall/'), false);
  const res = await mod.preloadLazyGroup('/models/crownfall/');
  assert.equal(res.totalFiles, 1);
  assert.equal(res.totalBytes, 200);
  assert.equal(fetchCounts.get('/models/crownfall/Mage.glb?v=2'), 1);
  assert.equal(stored.has('/models/crownfall/Mage.glb'), true);
  assert.equal(mod.isPackMarkedReady({ kind: 'lazy', prefix: '/models/crownfall/' }), true);
});
