import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadDirector() {
  const src = await readFile(new URL('../src/game/tacticalDirector.ts', import.meta.url), 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const director = await loadDirector();

test('early stages never spawn a specialised formation', () => {
  for (const roll of [0, 0.3, 0.6, 0.75, 0.9, 0.99]) {
    const plan = director.planFormation({ stage: 1, wave: 1, roll, maxUnits: 6 });
    const types = plan.units.map((u) => u.type);
    assert.ok(!types.includes('shielder'), `stage 1 must not open with shielders (roll ${roll})`);
    assert.ok(!types.includes('charger'), `stage 1 must not open with chargers (roll ${roll})`);
    assert.ok(!types.includes('brute'), `stage 1 must not open with brutes (roll ${roll})`);
  }
});

test('the shield wall puts casters behind the shields', () => {
  const plan = director.planFormation({ stage: 4, wave: 1, roll: 0.75, maxUnits: 6 });
  assert.equal(plan.id, 'phalanx');
  const shielders = plan.units.filter((u) => u.type === 'shielder');
  const spitters = plan.units.filter((u) => u.type === 'spitter');
  assert.equal(shielders.length, 2);
  assert.ok(spitters.length >= 1);
  for (const spitter of spitters) {
    for (const shielder of shielders) {
      assert.ok(spitter.zOffset < shielder.zOffset, 'spitters spawn further out than the shields');
    }
  }
});

test('a pincer sends both charges down the outer lanes', () => {
  // The charger's formation opens at stage 4 on the approved ladder, and the roll has to clear
  // the pincer band now that the branches above it (bloater wall, armored line) exist.
  const plan = director.planFormation({ stage: 4, wave: 1, roll: 0.8, maxUnits: 6 });
  assert.equal(plan.id, 'pincer');
  const chargers = plan.units.filter((u) => u.type === 'charger');
  assert.equal(chargers.length, 2);
  assert.ok(Math.abs(chargers[0].laneOffset) > 0.6 && Math.abs(chargers[1].laneOffset) > 0.6);
  assert.notEqual(Math.sign(chargers[0].laneOffset), Math.sign(chargers[1].laneOffset));
});

test('lane offsets stay inside the road and unit count respects the alive budget', () => {
  for (const stage of [1, 3, 5, 9, 15]) {
    for (const roll of [0.1, 0.4, 0.6, 0.8, 0.95]) {
      const plan = director.planFormation({ stage, wave: 2, roll, maxUnits: 2 });
      assert.ok(plan.units.length <= 2, 'never exceed the alive budget');
      for (const unit of plan.units) {
        assert.ok(Math.abs(unit.laneOffset) <= 1, 'lane offset is a fraction of the half-width');
        assert.ok(unit.zOffset < -20, 'enemies spawn ahead of the player');
      }
    }
  }
});

test('a zero budget spawns nothing', () => {
  const plan = director.planFormation({ stage: 9, wave: 3, roll: 0.95, maxUnits: 0 });
  assert.equal(plan.units.length, 0);
});

test('armored and caster mutator biases steer formations while preserving stage 1 safety', () => {
  const stage1 = director.planFormation({ stage: 1, wave: 1, roll: 0.2, maxUnits: 5, armoredBias: true });
  assert.equal(stage1.id, 'sprinkle');
  const ironWall = director.planFormation({ stage: 1, wave: 9, roll: 0.2, maxUnits: 5, armoredBias: true });
  assert.equal(ironWall.id, 'armored_line');
  assert.ok(ironWall.units.some((u) => u.type === 'brute'));
  const toxicFog = director.planFormation({ stage: 1, wave: 6, roll: 0.45, maxUnits: 5, casterBias: true });
  assert.equal(toxicFog.id, 'phalanx');
  assert.ok(toxicFog.units.some((u) => u.type === 'spitter'));
});
