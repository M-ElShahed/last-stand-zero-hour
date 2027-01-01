import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

/**
 * Two things this file guards, and the second is the one that matters.
 *
 * 1. `clampRunStage` keeps a launch stage inside the campaign range, because Instant Retry hands
 *    the endless wave back to `startMission` and the server's allowlist stops at 15.
 * 2. The component actually uses it. The engine and server tests pass with the wiring removed, so
 *    they cannot catch a revert of one line in LastStandGame.tsx — this reads the component and
 *    fails on the exact revert.
 */

const source = await readFile(new URL('../src/games/last-stand/LastStandGame.tsx', import.meta.url), 'utf8');

// The module is dependency-free TypeScript. CI has `typescript` installed; a bare checkout may
// not, and Node 22 strips the types itself, so try the transpiler and fall back to a direct import.
async function loadRunStage() {
  const url = new URL('../src/games/last-stand/runStage.ts', import.meta.url);
  try {
    const { default: ts } = await import('typescript');
    const src = await readFile(url, 'utf8');
    const out = ts.transpileModule(src, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
    return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
  } catch {
    return import(url.href);
  }
}

function between(startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, `missing ${startMarker}`);
  const end = source.indexOf(endMarker, start);
  assert.notEqual(end, -1, `missing ${endMarker}`);
  return source.slice(start, end);
}

test('a launch stage is clamped into the campaign range', async () => {
  const { clampRunStage } = await loadRunStage();
  assert.equal(clampRunStage(40, 15), 15, 'wave 40 retries as stage 15, not 40');
  assert.equal(clampRunStage(16, 15), 15);
  assert.equal(clampRunStage(3, 15), 3, 'a wave inside the range keeps its number');
  assert.equal(clampRunStage(1, 15), 1);
  assert.equal(clampRunStage(0, 15), 1);
  assert.equal(clampRunStage(-7, 15), 1);
  assert.equal(clampRunStage(undefined, 15), 1);
  assert.equal(clampRunStage(null, 15), 1);
  assert.equal(clampRunStage(Number.NaN, 15), 1);
});

test('startMission opens the session, the run and the telemetry key on the clamped stage', () => {
  const body = between('const startMission = async', 'const exitToLobby');
  assert.match(body, /const launchStage = clampRunStage\(stageDef\.stage, STAGES\.length\)/);
  assert.match(body, /runMetaRef\.current = \{ mode, stage: launchStage, daily \}/);
  assert.match(body, /stage: launchStage,/, 'the anti-cheat session must open on the clamped stage');
  assert.doesNotMatch(body, /stage: stageNum/, 'the raw override is the wave in endless');
  assert.match(body, /cityKey = resolvedCity \? resolvedCity\.id : `\$\{mode\}_s\$\{launchStage\}`/);
  assert.match(body, /addBreadcrumb\(`startRun:\$\{mode\}:s\$\{launchStage\}`\)/);
});

test('a pressed start cannot be held forever, and always frees the button', () => {
  const body = between('const startMission = async', 'const exitToLobby');
  assert.match(body, /atMost\(openSession\(\)\)/, 'the server has a limit');
  assert.match(body, /atMost\(modelStore\.ensureHeroLoaded\(h\.id\)\)/, 'and so has every squadmate model');
  assert.match(body, /finally \{\s*launchingRef\.current = false;/, 'a failed start must let the player press again');
});

test('the run-end verify and beacon use the opening stage, not the wave', () => {
  const verify = between('return verifyAntiCheatRun({', 'idToken,');
  assert.match(verify, /stage: antiCheatSessionRef\.current\?\.stage/, 'the session owns the stage');
  assert.doesNotMatch(verify, /stage: result\.stageNumber/, 'the wave is not a stage');

  const beacon = between('flushGameplayTelemetry({', 'outcome:');
  assert.match(beacon, /cityId: cityKey/);
  assert.match(beacon, /stage: runStage/);
  assert.doesNotMatch(beacon, /result\.stageNumber/, 'a wave past 15 is refused by the allowlist');

  const keyed = between('const runStage =', 'trackCityClear');
  assert.match(keyed, /const runStage = runMetaRef\.current\.stage \?\? result\.stageNumber/);
  assert.match(keyed, /`\$\{result\.mode\}_s\$\{runStage\}`/);
});
