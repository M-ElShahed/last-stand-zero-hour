import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { sep } from 'node:path';
import { codeOnly, readSource, repoPath, normaliseNewlines, repoRelative } from './lib-repo-source.mjs';

/**
 * The harness must not only work on the machine it was written on.
 *
 * Three bugs in one day, all of that shape: CRLF against a `\n` regex, backslashes out of
 * `path.relative`, and `new URL(...).pathname` fed to `readFile` (which is `/C:/...` on Windows and
 * percent-encoded for any path with a space). Each was caught by luck on somebody else's machine.
 *
 * So: every test reads source through `lib-repo-source.mjs`, and this file fails if one goes back to
 * the raw forms. It is a lint, deliberately - the alternative is discovering the fourth one the same
 * way as the first three.
 */

/** Files that predate the helper. The list only shrinks; nothing new may be added to it. */
// Empty: `test-scene-budget.mjs` was the only entry, and it lives in #112 now. The list only shrinks,
// so removing it here is the direction the rule wants.
const LEGACY_PATHNAME = new Set([]);
const LEGACY_READFILE = new Set([
  "lib-load-ts.mjs",
  "quality-gate.mjs",
  "test-armory-attachments.mjs",
  "test-armory-purchase-flow.mjs",
  "test-asset-cache.mjs",
  "test-attachments.mjs",
  "test-audio-unlock.mjs",
  "test-bestiary-stages.mjs",
  "test-bestiary.mjs",
  "test-boss-escorts.mjs",
  "test-boss-hp.mjs",
  "test-boss-phases.mjs",
  "test-campaign-cities.mjs",
  "test-cities.mjs",
  "test-core-loop.mjs",
  "test-crownfall-tactics.mjs",
  "test-daily-reward.mjs",
  "test-damage-numbers.mjs",
  "test-daylight-sky.mjs",
  "test-dodge.mjs",
  "test-explosion-budget.mjs",
  "test-field-guide.mjs",
  "test-formations.mjs",
  "test-gameplay-telemetry.mjs",
  "test-gate-collision.mjs",
  "test-gate-wiring.mjs",
  "test-guest-save.mjs",
  "test-hero-gates.mjs",
  "test-hero-roster.mjs",
  "test-hero-tower-math.mjs",
  "test-leaderboard-cold.mjs",
  "test-leaks.mjs",
  "test-lighting.mjs",
  "test-lobby-flat.mjs",
  "test-lobby-horizon.mjs",
  "test-lobby-outpost.mjs",
  "test-map-parity.mjs",
  "test-map-zoom.mjs",
  "test-mutators.mjs",
  "test-pickups.mjs",
  "test-profile-save.mjs",
  "test-road-materials.mjs",
  "test-run-wiring.mjs",
  "test-settings.mjs",
  "test-sound-mute.mjs",
  "test-spotlight.mjs",
  "test-squad-roles.mjs",
  "test-stage-access.mjs",
  "test-stars.mjs",
  "test-suite-coverage.mjs",
  "test-tactical-director.mjs",
  "test-ultimate-vfx.mjs",
  "test-visual-models.mjs",
  "test-weapon-ammo.mjs",
  "test-weapon-detail.mjs",
  "test-zombie-models.mjs"
]);

const SCRIPTS = repoPath('scripts');

async function testFiles() {
  const entries = await readdir(SCRIPTS, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.mjs'))
    .map((entry) => `scripts/${entry.name}`)
    .filter((rel) => rel !== 'scripts/test-harness-portability.mjs' && rel !== 'scripts/lib-repo-source.mjs');
}

test('a comment that mentions the pattern is not a violation', () => {
  // Main's point: the lint matches text, so a comment explaining the rule used to break it - which
  // teaches people to delete the comment instead of the code. Only code counts now.
  const comment = "// never write readFile(new URL('../x', import.meta.url)) in a test\nconst ok = 1;\n";
  assert.doesNotMatch(codeOnly(comment), /readFile\(\s*new URL\(/);
  const blockComment = "/* readFile(new URL('../x', import.meta.url)) */\nconst ok = 1;\n";
  assert.doesNotMatch(codeOnly(blockComment), /readFile\(\s*new URL\(/);
  const stringNote = "const note = 'readFile(new URL(...)) is banned';";
  assert.doesNotMatch(codeOnly(stringNote), /readFile\(\s*new URL\(/);
  const real = "const s = await readFile(new URL('../x', import.meta.url), 'utf8');";
  assert.match(codeOnly(real), /readFile\(\s*new URL\(/, 'and real code is still caught');
});

test('no test reads source through new URL(...).pathname', async () => {
  const offenders = [];
  for (const rel of await testFiles()) {
    const source = codeOnly(await readSource(rel));
    if (/new URL\([^)]*\)\.pathname/.test(source) && !LEGACY_PATHNAME.has(rel.split('/').pop())) offenders.push(rel);
  }
  assert.deepEqual(
    offenders,
    [],
    `use repoPath() from lib-repo-source.mjs: .pathname is not a filesystem path on Windows (${offenders.join(', ')})`
  );
});

test('no test hands a file URL straight to readFile', async () => {
  const offenders = [];
  for (const rel of await testFiles()) {
    const source = codeOnly(await readSource(rel));
    if (/readFile\(\s*new URL\(/.test(source) && !LEGACY_READFILE.has(rel.split('/').pop())) offenders.push(rel);
  }
  assert.deepEqual(offenders, [], `use readSource() from lib-repo-source.mjs (${offenders.join(', ')})`);
});

/**
 * The legacy list is the only escape hatch in this file, and until now nothing stopped it growing: the
 * check proves each listed file still violates, not that the list is shorter than yesterday, so one
 * line added a file and the rule was bypassed. The count is therefore capped. The cap is the count
 * measured when it was introduced, and it only ever goes down - a new entry has to be paid for by
 * converting something, or the cap has to be raised in a diff somebody reviews.
 */
const LEGACY_READFILE_CEILING = 56;

test('the legacy list cannot grow', () => {
  assert.ok(
    LEGACY_READFILE.size <= LEGACY_READFILE_CEILING,
    `the legacy readFile list has ${LEGACY_READFILE.size} entries, above the ceiling of ${LEGACY_READFILE_CEILING}: convert a file instead of adding one`
  );
});

test('the legacy list only shrinks', async () => {
  // A grandfather list that grows is a lint that has been defeated. Each entry has to still offend,
  // so converting a file without removing it from the list fails here.
  for (const name of LEGACY_PATHNAME) {
    const source = await readSource(`scripts/${name}`);
    assert.match(source, /new URL\([^)]*\)\.pathname/, `${name} no longer offends: remove it from LEGACY_PATHNAME`);
  }
  for (const name of LEGACY_READFILE) {
    const source = await readSource(`scripts/${name}`);
    assert.match(source, /readFile\(\s*new URL\(/, `${name} no longer offends: remove it from LEGACY_READFILE`);
  }
});

test('the helpers do what they claim', () => {
  assert.equal(normaliseNewlines('a\r\nb\rc\n'), 'a\nb\rc\n', 'CRLF becomes LF, a lone CR is left alone');
  const absolute = repoPath('src/game/data.ts');
  assert.ok(absolute.endsWith(`src${sep}game${sep}data.ts`), `repoPath returns a real path: ${absolute}`);
  assert.equal(repoRelative(absolute), 'src/game/data.ts', 'and it converts back with forward slashes');
});

test('a source read through the helper has no carriage returns', async () => {
  const source = await readSource('src/game/data.ts');
  assert.equal(source.includes('\r'), false);
  assert.ok(source.length > 0);
});
