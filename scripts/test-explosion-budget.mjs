import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadTypeScript(path) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);
}

// The explosion lives in the combat module since PR 1B moved it out of GameEngine. Same assertions,
// pointed at the file the code is in.
const engineSource = await readFile(new URL('../src/game/engine/CombatSystem.ts', import.meta.url), 'utf8');
const math = await loadTypeScript('../src/game/combatMath.ts');

function spawnExplosionBody() {
  const start = engineSource.indexOf('export function spawnExplosion(');
  assert.ok(start > -1, 'spawnExplosion not found');
  const end = engineSource.indexOf('export function spawnHitParticles(', start);
  assert.ok(end > start, 'spawnHitParticles not found after spawnExplosion');
  return engineSource.slice(start, end);
}

test('a full particle budget cannot disarm an explosion', () => {
  const body = spawnExplosionBody();
  const damageLoop = body.indexOf('for (const z of world.zombies)');
  assert.ok(damageLoop > -1, 'the explosion damage loop must exist');

  // The bug this guards: an early return on the particle budget above the damage loop, so a full
  // budget silently made grenades, barrels and the air strike harmless.
  const earlyReturn = /if \(!world\.particleRoom\(\)\) \{[^}]*return;/.test(body);
  assert.equal(earlyReturn, false, 'spawnExplosion must not return early on the particle budget');

  // Every budget check must sit above the damage loop, i.e. it may gate visuals only.
  let index = body.indexOf('particleRoom()');
  while (index > -1) {
    assert.ok(index < damageLoop, 'a particleRoom() check appears after the damage loop');
    index = body.indexOf('particleRoom()', index + 1);
  }

  assert.ok(body.slice(damageLoop).includes('world.damageZombie('), 'the damage loop must call damageZombie');
});

test('explosion reach includes the target radius and excludes what is out of range', () => {
  const origin = { x: 0, z: 0 };
  assert.equal(math.explosionHits({ x: 0, z: 0, radius: 0.5 }, origin, 2), true, 'dead centre');
  assert.equal(math.explosionHits({ x: 2.4, z: 0, radius: 0.5 }, origin, 2), true, 'edge contact inside reach');
  assert.equal(math.explosionHits({ x: 2.6, z: 0, radius: 0.5 }, origin, 2), false, 'just outside reach');
  assert.equal(math.explosionHits({ x: 3, z: 4, radius: 0 }, origin, 4.9), false, 'diagonal outside');
  assert.equal(math.explosionHits({ x: 3, z: 4, radius: 0.2 }, origin, 5), true, 'diagonal at the boundary');
});
