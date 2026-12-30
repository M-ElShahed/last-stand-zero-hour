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

test('a campaign escape can bring a run to the edge, never end it', async () => {
  // The claim in the comment, not the constant: a player on 5 HP taking an escape that would
  // otherwise be lethal survives on 1. The cap value alone never proved this.
  assert.equal(m.hpAfterEscape(5, 18), 1, 'a lethal escape must leave the player on 1 HP');
  assert.equal(m.hpAfterEscape(5, 4), 1);
  assert.equal(m.hpAfterEscape(40, 18), 22, 'a survivable escape must still cost its full share');
  assert.equal(m.hpAfterEscape(1, 18), 1, 'already on the edge, still not dead');
  assert.equal(m.hpAfterEscape(0, 18), 1, 'the floor never resurrects, it only refuses to kill');

  // And the wiring: the escape path must ask damagePlayer for the floor only when the rule says
  // this escape is protected, and it must tell the rule which mode it is in.
  const engine = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
  const labelAt = engine.indexOf('label: leakLabel(escape.damage)');
  assert.ok(labelAt > 0, 'the escape path must still report the escape label');
  const escapeCall = engine.slice(labelAt - 900, labelAt);
  assert.ok(
    escapeCall.includes('nonLethal: escape.protected'),
    'the floor must come from the escape rule, not a literal true'
  );
  assert.ok(
    escapeCall.includes("mode: this.runMode === 'endless' ? 'endless' : 'campaign'"),
    'the escape path must tell the rule which mode it is in'
  );
  assert.ok(
    engine.includes('if (escape.spendsProtection) this.escapeProtectionUsed = true;'),
    'the run must remember that it spent its one endless floor'
  );
  assert.ok(
    engine.includes('this.leakDamageThisStage = 0;'),
    'the cap must be resettable, or a spent cap costs nothing for the rest of the run'
  );
  assert.ok(
    engine.includes("Math.max(options?.nonLethal ? 1 : 0, this.hp - actual)"),
    'damagePlayer must be the one place the floor is applied'
  );
});

test('an escape says ESCAPED, not the breach vocabulary', () => {
  assert.equal(m.leakLabel(18), 'ESCAPED -18');
  assert.equal(m.leakLabel(0), 'ESCAPED');
  assert.equal(/BREACH/i.test(m.leakLabel(18)), false, 'a clip and an escape must read differently');
});

test('campaign keeps the floor: no escape is ever lethal, however many land', () => {
  let hp = 12;
  for (let i = 0; i < 20; i += 1) {
    const r = m.resolveEscape({ damage: 60, maxHp: 120, damageSoFar: i * 4, hp, mode: 'campaign', protectionUsed: false });
    hp = r.hpAfter;
    assert.equal(r.protected, true, 'a campaign escape is always floored');
    assert.equal(r.spendsProtection, false, 'campaign never spends the endless floor');
  }
  assert.equal(hp, 1, 'the player is left standing on 1 HP, not finished');
});

test('endless spends its floor once and then lets an escape kill', () => {
  const first = m.resolveEscape({ damage: 60, maxHp: 120, damageSoFar: 0, hp: 9, mode: 'endless', protectionUsed: false });
  assert.equal(first.hpAfter, 1, 'the one-shot floor leaves the player on 1 HP');
  assert.equal(first.spendsProtection, true, 'that escape spends the floor');

  const second = m.resolveEscape({ damage: 60, maxHp: 120, damageSoFar: 4, hp: 1, mode: 'endless', protectionUsed: true });
  assert.equal(second.hpAfter, 0, 'the next escape is allowed to kill');
  assert.equal(second.protected, false);
});

test('endless does not spend the floor on an escape that would not have killed', () => {
  const r = m.resolveEscape({ damage: 60, maxHp: 200, damageSoFar: 0, hp: 180, mode: 'endless', protectionUsed: false });
  assert.equal(r.spendsProtection, false);
  assert.equal(r.protected, true, 'it is still non-lethal, it just costs nothing extra');
  assert.ok(r.hpAfter < 180, 'and it still costs HP');
});

test('endless caps a protected escape but never caps one that comes after the floor is spent', () => {
  const cap = m.leakDamageCap(120);
  const protectedEscape = m.resolveEscape({ damage: 400, maxHp: 120, damageSoFar: 0, hp: 120, mode: 'endless', protectionUsed: false });
  assert.equal(protectedEscape.damage, cap, 'the cap holds while the floor is still available');
  assert.equal(protectedEscape.capped, true);

  const unprotected = m.resolveEscape({ damage: 400, maxHp: 120, damageSoFar: cap, hp: 120, mode: 'endless', protectionUsed: true });
  assert.equal(unprotected.capped, false, 'after the floor is spent the cap stops shielding the player');
  assert.ok(unprotected.damage > cap, 'and the escape costs more than a capped one');
});

test('a spent cap is re-armed by the per-wave reset, so endless never leaks for free', () => {
  const cap = m.leakDamageCap(120);
  const atCap = m.resolveEscape({ damage: 40, maxHp: 120, damageSoFar: cap, hp: 100, mode: 'endless', protectionUsed: false });
  assert.equal(atCap.damage, 0, 'inside one wave the cap still stops the bleeding');

  const nextWave = m.resolveEscape({ damage: 40, maxHp: 120, damageSoFar: 0, hp: 100, mode: 'endless', protectionUsed: false });
  assert.ok(nextWave.damage > 0, 'the next wave starts a fresh cap instead of zero damage for the rest of the run');
});

test('the endless cap reset is wired to the wave, and the floor is not re-armed by it', async () => {
  const engine = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');

  const waveBlockAt = engine.indexOf('if (this.runMode === \'endless\' && endlessWave > this.wave)');
  assert.ok(waveBlockAt > 0, 'the endless wave block must exist');
  const waveBlock = engine.slice(waveBlockAt, waveBlockAt + 400);
  assert.ok(
    waveBlock.includes('this.leakDamageThisStage = 0;'),
    'a new endless wave must re-arm the escape cap, or a spent cap costs nothing for the rest of the run'
  );
  assert.ok(
    !waveBlock.includes('this.escapeProtectionUsed = false;'),
    'a new wave must NOT hand the floor back - the floor is once per run'
  );

  const floorResets = engine.split('this.escapeProtectionUsed = false;').length - 1;
  assert.equal(floorResets, 1, 'the floor must be reset in exactly one place: the start of a run');
  const floorResetAt = engine.indexOf('this.escapeProtectionUsed = false;');
  const runResetAt = engine.indexOf('this.leakDamageThisStage = 0;');
  assert.ok(
    runResetAt > 0 && floorResetAt > runResetAt && floorResetAt - runResetAt < 200,
    'that reset must sit with the run reset, not somewhere else'
  );
});
