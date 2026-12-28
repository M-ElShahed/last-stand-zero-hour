import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadTs(relPath) {
  const src = await readFile(new URL(relPath, import.meta.url), 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const spotlight = await loadTs('../src/game/spotlight.ts');
const engineSource = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');

test('every archetype introduced in a city has exactly one intro line', () => {
  const kinds = spotlight.SPOTLIGHT_INTROS.map((intro) => intro.kind);
  assert.deepEqual([...kinds].sort(), ['bloater', 'brute', 'charger', 'runner', 'shielder', 'spitter']);
  const stages = Object.fromEntries(spotlight.SPOTLIGHT_INTROS.map((i) => [i.kind, i.stage]));
  assert.equal(stages.runner, 2, 'runner debuts in City 2');
  assert.equal(stages.shielder, 3);
  assert.equal(stages.spitter, 3);
  assert.equal(stages.bloater, 4);
  assert.equal(stages.charger, 4);
  assert.equal(stages.brute, 5);
});

test('an intro fires only on its own stage, and never for an unknown kind', () => {
  assert.equal(spotlight.spotlightFor('runner', 2).kind, 'runner');
  assert.equal(spotlight.spotlightFor('runner', 3), null, 'runner is not announced again in City 3');
  assert.equal(spotlight.spotlightFor('brute', 4), null, 'brute waits for City 5');
  assert.equal(spotlight.spotlightFor('walker', 2), null, 'the starter archetype needs no hint');
  assert.equal(spotlight.spotlightFor('runner', null), null);
  assert.equal(spotlight.spotlightFor('runner', undefined), null);
});

test('every hint is a single readable line in both languages', () => {
  for (const intro of spotlight.SPOTLIGHT_INTROS) {
    assert.ok(intro.hintEn.length > 12 && intro.hintEn.length <= 90, `${intro.kind} English hint length`);
    assert.ok(intro.hintAr.length > 8, `${intro.kind} Arabic hint missing`);
    assert.equal(intro.hintEn.includes('\n'), false);
  }
  assert.ok(spotlight.SPOTLIGHT_HINT_SEC >= 4 && spotlight.SPOTLIGHT_HINT_SEC <= 8);
});

test('the engine announces once per run and feeds the HUD', () => {
  assert.ok(engineSource.includes('maybeSpotlight(type)'), 'spawning an archetype must consult the spotlight');
  assert.ok(
    engineSource.includes('this.spotlightsShown.has(intro.kind)'),
    'an intro must not repeat inside a run'
  );
  assert.ok(engineSource.includes('this.spotlightsShown.clear()'), 'a new run must reset the shown set');
  assert.ok(engineSource.includes('spotlightHintEn: this.spotlightHint?.en ?? null'));

  // The hint is carried by the HUD chip alone. A world-positioned floating copy shipped the
  // English string to Arabic players and ran off both edges of a 390-wide screen.
  const body = engineSource.slice(
    engineSource.indexOf('private maybeSpotlight('),
    engineSource.indexOf('private spawnZombie(')
  );
  assert.equal(
    body.includes('emitFloating'),
    false,
    'the spotlight hint must not be drawn as in-world floating text'
  );
  assert.ok(body.includes('intro.hintEn') && body.includes('intro.hintAr'), 'both languages must reach the HUD');
});
