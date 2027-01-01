import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';

const modelLoaderSrc = await readFile(new URL('../src/game/modelLoader.ts', import.meta.url), 'utf8');
const characterMeshSrc = await readFile(new URL('../src/game/characterMesh.ts', import.meta.url), 'utf8');
const environmentSrc = await readFile(new URL('../src/game/environment.ts', import.meta.url), 'utf8');
const engineSrc = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
const squadSrc = await readFile(new URL('../src/game/engine/SquadFormation.ts', import.meta.url), 'utf8');
const mapSrc = await readFile(new URL('../src/shared/map/WorldMap.tsx', import.meta.url), 'utf8');
const uiSrc = await readFile(new URL('../src/games/last-stand/LastStandGame.tsx', import.meta.url), 'utf8');

const firebaseSrc = await readFile(new URL('../src/firebase.ts', import.meta.url), 'utf8');

test('all Nour, Zombie variant, and staged prop GLBs belong to the realistic Mixamo/RPM character family and exist cleanly on disk', async () => {
  const glbUrls = new Set(
    [...modelLoaderSrc.matchAll(/['"](\/(?:assets|models)\/[^'"]+\.glb)['"]/g)].map((m) => m[1])
  );
  assert.ok(glbUrls.has('/models/hero_nour.glb'));
  for (const body of ['shirt', 'doctor', 'worker', 'plaid']) assert.ok(glbUrls.has(`/models/zombie_${body}.glb`), body);
  assert.ok(!modelLoaderSrc.includes('Characters_Lis.glb'), 'Quaternius Lis must not be used for Nour');
  assert.ok(!modelLoaderSrc.includes('zombie_basic.glb'), 'Quaternius zombie_basic must not be used');
  assert.ok(!modelLoaderSrc.includes('zombie_runner.glb'), 'Quaternius zombie_runner must not be used');
  assert.ok(!modelLoaderSrc.includes('zombie_bloater.glb'), 'Quaternius zombie_bloater must not be used');
  assert.ok(!modelLoaderSrc.includes('Zombie_Arm.glb'), 'Quaternius Zombie_Arm must not be used');
  assert.ok(!modelLoaderSrc.includes('zombie_hazmat.glb'), 'Sideways hazmat GLB must not be used');
  assert.ok(!/nour:\s*\{[^}]*hero_sara\.glb/.test(modelLoaderSrc), 'Nour must not reuse hero_sara.glb');

  for (const rel of glbUrls) {
    const fileUrl = new URL(`../public${rel}`, import.meta.url);
    const info = await stat(fileUrl);
    assert.ok(info.size > 1024, `${rel} must be non-empty`);
    const buf = await readFile(fileUrl);
    assert.equal(buf.subarray(0, 4).toString('utf8'), 'glTF', `${rel} must be valid GLB`);
  }
});

test('Nour hero styling, realistic zombie archetypes, 5-hero squad, active boss, interactive WorldMap, and Admin QA Sandbox are wired', () => {
  assert.ok(characterMeshSrc.includes("hero.id === 'nour'") && characterMeshSrc.includes('nourShirtMap'), 'Nour must have dedicated shader & gear');
  assert.ok(characterMeshSrc.includes('modelStore.cloneZombie(type, n)') && modelLoaderSrc.includes('prepareZombie(type,'), 'Every zombie kind must be built from its own body, clothes and walk');
  assert.ok(characterMeshSrc.includes('setEffectiveTimeScale'), 'Hero run stride must adapt to strafe speed');
  assert.ok(firebaseSrc.includes("'nour'") && firebaseSrc.includes('adminResetPlayerProfile'), 'Firebase profile sanitizer and reset helper must support Nour & verified Admin');
  assert.ok(uiSrc.includes('showAdminQa && isAdmin') && uiSrc.includes('handleAdminResetFresh'), 'Admin QA Sandbox UI must be strictly gated to verified Admin');

  for (const archetype of ['runner', 'spitter', 'bloater', 'charger', 'shielder', 'brute', 'boss']) {
    assert.ok(
      characterMeshSrc.includes(`type === '${archetype}'`),
      `Zombie archetype '${archetype}' must have visual differentiation`
    );
  }

  assert.ok(engineSrc.includes('this.squadRigs.length >= 4'), 'Squad cap must allow 4 squadmates (5 total)');
  const formationBlock = squadSrc.match(/SQUAD_FORMATION\s*=\s*\[([\s\S]*?)\]/)?.[1] || '';
  assert.equal((formationBlock.match(/\{\s*x:/g) || []).length, 4, 'SQUAD_FORMATION must hold 4 staggered slots');
  assert.ok(engineSrc.includes('bossThrowTimer') && engineSrc.includes('bossSlamTimer'), 'Boss must stay active with slams and throws');
  assert.ok(
    mapSrc.includes('r={tapRadius}') && mapSrc.includes('tapRadiusFor(') && mapSrc.includes('neighbourOf('),
    'WorldMap must provide mobile hitboxes (a fixed 44px tap target from mapMath.ts, not a map-unit radius) and city arrows'
  );
  assert.ok(uiSrc.includes('mapPreviewCityId'), 'LastStandGame WorldMap must allow inspecting any tapped city');
});

test('the city signage and the stage grid are wired to the city, not to the visual act', () => {
  // Zaki mutation-tested the first version of the split: putting the gantry back behind
  // `cityTheme && actId === 1`, and the grid back on `chapterId`, both left the suite green.
  // These assertions are the ones that actually catch that.
  assert.equal(
    /cityTheme\s*&&\s*actId/.test(environmentSrc),
    false,
    'the city theme must not be gated on the act: that is what hid the names of stages 6-15'
  );
  // The campaign is one chapter of fifteen cities, so the dock lists every stage in order instead
  // of grouping them. The act still exists (it drives the theme), but it must not filter the rail:
  // a chapter or act filter here is what made stages 6-15 look like a second and third chapter.
  assert.ok(
    /STAGES\.map\(\(st\)\s*=>/.test(uiSrc),
    'the campaign rail must list all fifteen stages in order'
  );
  assert.equal(
    /STAGES\.filter\(\(s\)\s*=>\s*s\.(chapterId|actId)\s*===?\s*selectedChapter/.test(uiSrc),
    false,
    'a single Africa chapter must not filter the stage list by chapter or act'
  );
  assert.equal(
    /STAGES\.filter\(\(s\)\s*=>\s*s\.chapterId/.test(uiSrc),
    false,
    'the stage list must never be grouped by chapterId'
  );
  assert.ok(
    /getChapterById\(params\.stage\.actId\)/.test(engineSrc),
    'the engine theme must resolve from actId'
  );
});

test('every chapter city has a visual theme whose signage names that city, and no old region survives', async () => {
  // The stage's signage is drawn in-world, so a theme still reading "DUBAI NEON HWY" while the
  // stage is Harare is a lie the player sees. This covers all fifteen, not the first five.
  const cityIds = ['cairo', 'alexandria', 'khartoum', 'nairobi', 'johannesburg', 'kampala', 'kigali',
    'dar_es_salaam', 'lusaka', 'harare', 'gaborone', 'windhoek', 'maputo', 'luanda', 'cape_town'];
  for (const cityId of cityIds) {
    assert.ok(environmentSrc.includes(`${cityId}: {`), `Missing visual theme for city '${cityId}'`);
  }
  // Case-insensitive, word-bounded, and over every file that can carry a city name. The first
  // version of this check only looked at environment.ts in capitals, so a lowercase leftover or
  // a stale name in worldData.ts passed it - a check that looked like a check.
  const stale = ['riyadh', 'doha', 'beirut', 'dubai', 'athens', 'rome', 'vienna', 'paris',
    'berlin', 'amman', 'istanbul', 'madrid', 'london', 'desert passage', 'masmak', 'acropolis',
    'danube', 'seine', 'brandenburg'];
  const worldDataSrc = await readFile(new URL('../src/shared/map/worldData.ts', import.meta.url), 'utf8');
  const citiesSrc = await readFile(new URL('../src/game/cities.ts', import.meta.url), 'utf8');
  const scanned = [
    ['environment.ts', environmentSrc],
    ['worldData.ts', worldDataSrc],
    ['cities.ts', citiesSrc],
  ];
  for (const [file, source] of scanned) {
    for (const name of stale) {
      // `\b` counts `_` as a word character, so a snake_case id like rome_neon slipped past, and
      // a hyphenated desert-passage did too. City ids and display names are written with both, and
      // with neither: `dubaiHighway` and `desertPassage` are camelCase, and the old `i` flag made
      // the trailing boundary reject the capital that follows the name. The name is matched with
      // per-letter case classes instead, so the boundary can tell a capital from a continuation.
      const letters = (word) =>
        word
          .split('')
          .map((ch) => (/[a-z]/i.test(ch) ? `[${ch.toLowerCase()}${ch.toUpperCase()}]` : ch))
          .join('');
      const body = name.split(' ').map(letters).join('[ _-]*');
      const pattern = new RegExp(`(?<![A-Za-z0-9])${body}(?![a-z0-9])`);
      assert.equal(
        pattern.test(source),
        false,
        `${file} still names "${name}", a region that is not in chapter one`
      );
    }
  }
  assert.ok(environmentSrc.includes("modelStore.cloneProp('armoredPickup')"));
  assert.ok(engineSrc.includes("modelStore.cloneProp('barrel')"));
  assert.ok(engineSrc.includes("modelStore.cloneProp('crate')"));
  assert.ok(engineSrc.includes('modelStore.collectProtectedPropAssets'));
});
