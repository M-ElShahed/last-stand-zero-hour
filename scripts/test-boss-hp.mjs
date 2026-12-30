import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadTsGraph } from './lib-load-ts.mjs';

const { mod: bossHp } = await loadTsGraph('../src/game/engine/bossHp.ts');
const { mod: phases } = await loadTsGraph('../src/game/bossPhases.ts');
const { mod: data } = await loadTsGraph('../src/game/data.ts');

const LIBERATION = phases.LIBERATION_BOSS_BASE_HP;

/**
 * The expression `buildZombieEntity` carried inline before the extraction, copied here from
 * `f964123` on purpose: this test exists to prove the move to `bossHp.ts` changed no number, and a
 * copy that reads the new function could only agree with itself.
 *
 * It stops being the reference the day the balance curve lands in `#80ب`; at that point the
 * expected numbers come from the decision, not from history, and this copy is deleted.
 */
function beforeExtraction({ stage, runMode, wave }) {
  const stageScale = stage ? stage.zombieHpScale : 1;
  const waveScale = runMode === 'endless' ? Math.pow(1.12, wave - 1) : 1;
  const totalHpScale = stageScale * waveScale;
  const isLiberation = Boolean(stage?.isChapterBoss && stage.stage === 5 && runMode === 'campaign');
  const bossMult = stage && !stage.isChapterBoss && runMode === 'campaign' ? 0.5 : 1.0;
  const baseHp = isLiberation ? LIBERATION : 920 * bossMult;
  return Math.round(baseHp * totalHpScale);
}

const after = ({ stage, runMode, wave }) => bossHp.bossHpForStage(stage, runMode, wave, LIBERATION);

test('the extracted boss HP matches the inline expression on every real stage and wave', () => {
  const stages = [null, ...data.STAGES];
  const waves = Array.from({ length: 150 }, (_, i) => i + 1);
  let checked = 0;
  for (const stage of stages) {
    for (const runMode of ['campaign', 'endless']) {
      for (const wave of waves) {
        const input = { stage, runMode, wave };
        const want = beforeExtraction(input);
        const got = after(input);
        assert.equal(
          got,
          want,
          `stage ${stage ? stage.stage : 'none'} (${runMode}) wave ${wave}: was ${want}, now ${got}`
        );
        checked++;
      }
    }
  }
  assert.ok(checked >= 448, `expected at least 448 combinations, checked ${checked}`);
});

test('a chapter boss outside stage 5 keeps the full base HP instead of the sector half', () => {
  // The bug this guards: `isChapterBoss` and "the liberation boss's own base HP" are two questions,
  // and answering the second with the first halved every chapter boss after stage 5.
  const later = data.STAGES.filter((s) => s.isChapterBoss && s.stage !== 5);
  assert.ok(later.length > 0, 'the chapter has more than one chapter boss');
  for (const stage of later) {
    const hp = after({ stage, runMode: 'campaign', wave: 1 });
    assert.equal(
      hp,
      Math.round(920 * stage.zombieHpScale),
      `stage ${stage.stage} is a chapter boss, so it pays full base HP, not the sector half`
    );
  }
  const liberation = data.STAGES.find((s) => s.stage === 5);
  assert.equal(
    after({ stage: liberation, runMode: 'campaign', wave: 1 }),
    Math.round(LIBERATION * liberation.zombieHpScale),
    'stage 5 pays the liberation base HP, scaled by the stage'
  );
});

test('the engine asks the mapping for its boss HP instead of building the inputs itself', async () => {
  // The last bug was a call site that passed one flag where the formula needed two, so the wiring
  // is part of what this guards: the engine hands the stage row over and takes what comes back.
  const engine = await readFile(new URL('../src/game/engine/EnemySystem.ts', import.meta.url), 'utf8');
  assert.match(
    engine,
    /bossTotalHp = bossHpForStage\(stage, runMode, wave, LIBERATION_BOSS_BASE_HP\)/,
    'the boss branch must call bossHpForStage with the stage row itself'
  );
  assert.doesNotMatch(
    engine,
    /bossMaxHp\(\{/,
    'the engine must not build the formula inputs itself, which is how the flags got collapsed'
  );
});
