import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadRoles() {
  const src = await readFile(new URL('../src/game/squadRoles.ts', import.meta.url), 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const m = await loadRoles();

test('the guard fires sooner with a fuller squad but never faster than the floor', () => {
  assert.equal(m.squadGuardCooldownSec(1), 14);
  assert.equal(m.squadGuardCooldownSec(2), 7);
  assert.equal(m.squadGuardCooldownSec(4), 3.5);
  assert.equal(m.squadGuardCooldownSec(9), m.SQUAD_GUARD_MIN_SEC, 'a huge squad must not become immortal');
  assert.equal(m.squadGuardCooldownSec(0), 14, 'an empty squad falls back to the base window');
});

test('no heroes means no perks', () => {
  const perks = m.aggregateSquadPerks([]);
  assert.equal(perks.healPulseShare, 0);
  assert.equal(perks.breachDamageMult, 1);
  assert.equal(perks.armorShredMult, 1);
  assert.equal(perks.specialDamageMult, 1);
});

test('each deployed hero adds exactly its own effect', () => {
  assert.ok(m.aggregateSquadPerks(['sara']).healPulseShare > 0);
  assert.ok(m.aggregateSquadPerks(['tarek']).breachDamageMult < 1);
  assert.ok(m.aggregateSquadPerks(['nour']).armorShredMult > 1);
  assert.ok(m.aggregateSquadPerks(['elena']).specialDamageMult > 1);
  const marcus = m.aggregateSquadPerks(['marcus']);
  assert.equal(marcus.healPulseShare, 0);
  assert.equal(marcus.breachDamageMult, 1);
});

test('duplicates do not stack', () => {
  const one = m.aggregateSquadPerks(['sara']);
  const two = m.aggregateSquadPerks(['sara', 'sara']);
  assert.equal(one.healPulseShare, two.healPulseShare);
});

test('a duplicated Marcus is still one Marcus', () => {
  // The commander's perk is the squad's damage, so a second Marcus would double it if the fold
  // multiplied instead of assigning. Two of the same hero is a composition the squad can actually
  // field, which is why this is proved rather than assumed.
  const one = m.aggregateSquadPerks(['marcus']);
  const two = m.aggregateSquadPerks(['marcus', 'marcus']);
  assert.equal(one.squadDamageMult, 1 + m.SQUAD_PERK_VALUES.marcusSquadDamageBonus);
  assert.equal(two.squadDamageMult, one.squadDamageMult, 'two Marcuses cannot buy the squad more damage');
});

test('Elena only bonuses the specialists', () => {
  assert.ok(m.isSpecialTarget('spitter'));
  assert.ok(m.isSpecialTarget('charger'));
  assert.ok(!m.isSpecialTarget('walker'));
  assert.ok(!m.isSpecialTarget('runner'));
});
