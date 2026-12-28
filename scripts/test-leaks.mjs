import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadModule(path, replacements = []) {
  let src = await readFile(new URL(path, import.meta.url), 'utf8');
  for (const [from, to] of replacements) src = src.split(from).join(to);
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const balance = await loadModule('../src/shared/data/balanceConfig.ts');
const balanceUrl = `data:text/javascript;base64,${Buffer.from(ts.transpileModule(
  await readFile(new URL('../src/shared/data/balanceConfig.ts', import.meta.url), 'utf8'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }
).outputText).toString('base64')}`;
const m = await loadModule('../src/game/leaks.ts', [
  ["from '../shared/data/balanceConfig'", `from '${balanceUrl}'`],
]);

test('an escape costs a share of the zombie that got past, with a floor', () => {
  assert.equal(m.leakDamage({ damage: 40, maxHp: 120, damageSoFar: 0 }).damage, 18);
  assert.equal(
    m.leakDamage({ damage: 2, maxHp: 120, damageSoFar: 0 }).damage,
    balance.LEAK_MIN_DAMAGE,
    'a walker must still register'
  );
  const brute = m.leakDamage({ damage: 30, maxHp: 120, damageSoFar: 0 }).damage;
  const walker = m.leakDamage({ damage: 10, maxHp: 120, damageSoFar: 0 }).damage;
  assert.ok(brute > walker, 'a bigger zombie must cost more than a small one');
});

test('the stage cap stops leaks from spiralling', () => {
  const cap = m.leakDamageCap(120);
  assert.ok(cap > 0 && cap < 120, 'the cap must bite without being lethal on its own');
  let paid = 0;
  for (let i = 0; i < 40; i += 1) {
    const step = m.leakDamage({ damage: 40, maxHp: 120, damageSoFar: paid });
    paid += step.damage;
  }
  assert.equal(paid, cap, 'twenty escapes of a brute must stop at the cap, not exceed it');
});

test('the escape that reaches the cap is reported as capped, and later ones cost nothing', () => {
  const cap = m.leakDamageCap(120);
  const almost = m.leakDamage({ damage: 40, maxHp: 120, damageSoFar: cap - 2 });
  assert.equal(almost.damage, 2);
  assert.equal(almost.capped, true);
  const spent = m.leakDamage({ damage: 40, maxHp: 120, damageSoFar: cap });
  assert.equal(spent.damage, 0);
  assert.equal(spent.capped, true);
});

test('the cap scales with the run, not with a fixed number', () => {
  assert.ok(m.leakDamageCap(200) > m.leakDamageCap(120));
  assert.equal(m.leakDamageCap(0), 0, 'a dead or unset max HP cannot produce a cap');
});

test('an escape says ESCAPED, not the breach vocabulary', () => {
  assert.equal(m.leakLabel(18), 'ESCAPED -18');
  assert.equal(m.leakLabel(0), 'ESCAPED');
  assert.equal(/BREACH/i.test(m.leakLabel(18)), false, 'a clip and an escape must read differently');
});
