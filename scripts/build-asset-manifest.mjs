#!/usr/bin/env node
/**
 * Builds public/asset-manifest.json: every Last Stand model with its content hash, byte size and a
 * versioned URL. The versioned URL is what makes `immutable` caching safe: a new build produces new
 * hashes, so a new URL, so no device can pin a stale model behind a year-long cache header.
 *
 * Run with: node scripts/build-asset-manifest.mjs
 * Deterministic: same files in, same manifest out.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const modelsDir = path.join(root, 'public', 'models');
const outFile = path.join(root, 'public', 'asset-manifest.json');

/** Last Stand models the game actually loads. Kept explicit so stray files never enter the pack. */
const LAST_STAND_MODELS = [
  'soldier.glb',
  'hero_elena_hd.glb',
  'hero_sara.glb',
  'hero_tarek.glb',
  'sara_anims.glb',
  'zombie.glb',
  'zombie_basic.glb',
  'zombie_runner.glb',
  'zombie_bloater.glb',
  'rpm_idle.glb',
  'rpm_run.glb',
];

/** The core set a first session cannot start without: one hero plus the base enemies. */
const CORE_SET = ['soldier.glb', 'zombie.glb', 'zombie_basic.glb'];

const assets = [];
let totalBytes = 0;
let coreBytes = 0;

for (const name of LAST_STAND_MODELS) {
  const file = path.join(modelsDir, name);
  if (!fs.existsSync(file)) {
    console.warn(`skip missing model: ${name}`);
    continue;
  }
  const buf = fs.readFileSync(file);
  const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
  const bytes = buf.byteLength;
  totalBytes += bytes;
  if (CORE_SET.includes(name)) coreBytes += bytes;
  assets.push({
    path: `/models/${name}`,
    url: `/models/${name}?v=${hash}`,
    hash,
    bytes,
    core: CORE_SET.includes(name),
  });
}

const manifest = {
  version: crypto.createHash('sha256').update(assets.map((a) => a.hash).join('')).digest('hex').slice(0, 12),
  generatedAt: new Date().toISOString(),
  totalBytes,
  coreBytes,
  assets,
};

fs.writeFileSync(outFile, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(
  `asset-manifest.json: ${assets.length} models, ${(totalBytes / 1024 / 1024).toFixed(2)} MB ` +
    `(core ${(coreBytes / 1024 / 1024).toFixed(2)} MB), version ${manifest.version}`
);
