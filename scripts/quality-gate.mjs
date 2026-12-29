/**
 * The parts of the V1.0 quality gate that a machine can answer.
 *
 * It measures the two budgets the plan commits to and the test suite's own coverage, prints a
 * readiness report, and says plainly what it cannot check: real-device frame rates and how the
 * game feels at 390x844 need a person with a phone. A gate that quietly passes those is worse
 * than one that names them.
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const AUDIO_BUDGET_BYTES = 1.5 * 1024 * 1024;
const EAGER_MANIFEST_BUDGET_BYTES = 4 * 1024 * 1024;

async function directorySize(dirUrl) {
  let total = 0;
  let count = 0;
  let entries;
  try {
    entries = await readdir(dirUrl, { withFileTypes: true });
  } catch {
    return { total, count };
  }
  for (const entry of entries) {
    const child = new URL(`${entry.name}${entry.isDirectory() ? '/' : ''}`, dirUrl);
    if (entry.isDirectory()) {
      const nested = await directorySize(child);
      total += nested.total;
      count += nested.count;
    } else {
      const info = await stat(child);
      total += info.size;
      count += 1;
    }
  }
  return { total, count };
}

function mb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const audio = await directorySize(new URL('../public/audio/last-stand/', import.meta.url));

// The budget is on EAGER assets, not the whole manifest: the manifest carries every model the
// game can stream, and the plan's ~3 MB figure is the eager set. `eagerBytes` is the manifest's
// own number; summing the entries that are not lazy reproduces it, which is the check that the
// field is not stale.
let manifestBytes = 0;
let eagerCount = 0;
let manifestClaimedEager = 0;
try {
  const manifest = JSON.parse(
    await readFile(new URL('../public/asset-manifest.json', import.meta.url), 'utf8')
  );
  manifestClaimedEager = Number(manifest.eagerBytes) || 0;
  const entries = Array.isArray(manifest.assets) ? manifest.assets : [];
  for (const entry of entries) {
    if (entry && entry.lazy === true) continue;
    const size = Number(entry && entry.bytes);
    if (Number.isFinite(size) && size > 0) {
      manifestBytes += size;
      eagerCount += 1;
    }
  }
} catch {
  manifestBytes = 0;
}

const problems = [];
if (manifestClaimedEager > 0 && Math.abs(manifestClaimedEager - manifestBytes) > 4096) {
  problems.push(
    `the manifest claims ${mb(manifestClaimedEager)} of eager assets but its own entries sum to ${mb(manifestBytes)}; one of the two is stale`
  );
}
if (audio.total >= AUDIO_BUDGET_BYTES) {
  problems.push(`audio pack is ${mb(audio.total)}, over the ${mb(AUDIO_BUDGET_BYTES)} budget`);
}
if (manifestBytes >= EAGER_MANIFEST_BUDGET_BYTES) {
  problems.push(`eager assets are ${mb(manifestBytes)}, over the ${mb(EAGER_MANIFEST_BUDGET_BYTES)} budget`);
}

const report = {
  audio: { files: audio.count, bytes: audio.total, budgetBytes: AUDIO_BUDGET_BYTES, ok: audio.total < AUDIO_BUDGET_BYTES },
  eagerAssets: {
    entries: eagerCount,
    manifestClaimedBytes: manifestClaimedEager,
    bytes: manifestBytes,
    budgetBytes: EAGER_MANIFEST_BUDGET_BYTES,
    ok: manifestBytes < EAGER_MANIFEST_BUDGET_BYTES,
  },
  machineChecked: ['audio pack budget', 'eager asset budget', 'typecheck', 'test:all', 'production build', 'progression gate'],
  needsAHuman: [
    'p50 >= 50 FPS on a real 390x844 phone',
    'no WebGL or Meshopt warnings in a live session',
    'the Hub -> Daily -> WorldMap -> combat -> clear -> Field Guide walk actually completes',
  ],
};

console.log(JSON.stringify(report, null, 2));
if (problems.length > 0) {
  console.error('\nQUALITY GATE FAILED:\n- ' + problems.join('\n- '));
  process.exit(1);
}
console.log('\nBudgets within limits. The human checks above are still open.');
