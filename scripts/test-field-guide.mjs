import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const game = await readFile(new URL('../src/games/last-stand/LastStandGame.tsx', import.meta.url), 'utf8');
const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');

test('the guide is reachable from the lobby and reads the saved discoveries', () => {
  assert.ok(game.includes('showFieldGuide'), 'no guide state: the screen cannot open');
  assert.ok(
    game.includes('bestiaryCards(profile.discoveredZombies)'),
    'the guide must read the profile, or every entry shows as locked'
  );
  assert.ok(game.includes('bestiaryProgress(profile.discoveredZombies)'));
});

test('a locked entry never leaks its name', () => {
  // The card name is a ternary guarded by `discovered`; a locked card prints the placeholder.
  const start = game.indexOf('{cards.map(');
  assert.ok(start > 0, 'guide cards are gone');
  const body = game.slice(start, game.indexOf('{/* ', start + 10) > 0 ? game.indexOf('{/* ', start + 10) : start + 8000);
  const nameLines = body.split('\n').filter((line) => /entry\.name(En|Ar)/.test(line));
  assert.ok(nameLines.length >= 1, 'the card name is not rendered');
  for (const line of nameLines) {
    assert.ok(
      line.includes('discovered ?'),
      `a card name is printed without a discovered guard: ${line.trim()}`
    );
  }
  assert.ok(body.includes("'???'") && body.includes("'؟؟؟'"), 'locked cards must show a placeholder name');
  assert.ok(body.includes('hint.ar') && body.includes('hint.en'), 'locked cards must carry the hint');
});

test('both languages are wired', () => {
  const start = game.indexOf('🧬 Infected Field Guide');
  const body = game.slice(start, start + 4000);
  for (const key of ['nameAr', 'skillsAr', 'counterAr', 'hint.ar', 'hint.en', 'nameEn', 'skillsEn', 'counterEn']) {
    assert.ok(body.includes(key), `the guide never renders ${key}`);
  }
});

test('the dock row wraps, so the Guide chip cannot run off the edge in RTL', () => {
  // The row was measured in LTR only: at 390 it fit exactly in English, and the longer Arabic
  // labels pushed the last chip 25px past the screen edge in RTL with no wrap to fall back on.
  const rowStart = css.indexOf('.dock-top-row {');
  const row = css.slice(rowStart, css.indexOf('}', rowStart) + 1);
  assert.ok(/flex-wrap:\s*wrap/.test(row), '.dock-top-row must wrap instead of overflowing');
  const tabsStart = css.indexOf('.chapter-tabs {');
  const tabs = css.slice(tabsStart, css.indexOf('}', tabsStart) + 1);
  assert.ok(/flex-wrap:\s*wrap/.test(tabs), '.chapter-tabs must wrap among themselves too');
});

test('the guide styles exist', () => {
  for (const cls of ['.guide-grid', '.guide-card', '.guide-card.locked', '.guide-bar-seg', '.guide-card-counter']) {
    assert.ok(css.includes(cls), `missing ${cls}`);
  }
});
