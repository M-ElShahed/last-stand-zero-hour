import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

import { renderBoard, STATE_LABELS } from '../public/qa/board.js';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
// PR titles come from GitHub, so they can carry a quote or an ampersand; the render escapes them.
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const board = JSON.parse(await read('../docs/qa-board.json'));
const page = await read('../public/qa/index.html');

test('the board carries the four tabs the owner asked for, in his order', () => {
  assert.deepEqual(
    board.tabs.map((tab) => tab.id),
    ['live', 'on-the-way', 'coming', 'decisions'],
  );
});

test('every item says what it is and where it stands', () => {
  for (const tab of board.tabs) {
    for (const item of tab.items) {
      assert.ok(item.id, `an item in ${tab.id} has no id`);
      assert.ok(String(item.title ?? '').trim(), `${item.id} has no title`);
      assert.ok(STATE_LABELS[item.state], `${item.id} has state "${item.state}", which has no label`);
    }
  }
});

test('the page reads the same bytes as the source', () => {
  // On a PR this is the invariant. Freshness is main's job: `.github/workflows/qa-board.yml` regenerates
  // the board on every push to main and fails loudly if a merge changes nothing, because a self-updating
  // file that has quietly stopped updating is the failure mode this shape hides best.
  execFileSync('node', ['scripts/build-qa-board.mjs', '--check'], { stdio: 'pipe' });
});

test('the served copy cannot drift from the source in docs/', async () => {
  const served = await read('../public/qa/qa-board.json');
  assert.equal(served, await read('../docs/qa-board.json'));
});

/**
 * The honesty constraint, as a test: there are no action controls on the page until the
 * write path exists. A dead button teaches the owner the tool does not work.
 */
test('the page has no controls of its own', () => {
  for (const pattern of [/<button/i, /<input/i, /<form/i, /onclick=/i]) {
    assert.doesNotMatch(page, pattern, `index.html contains ${pattern}`);
  }
  // The line that replaces the buttons: where feedback actually goes. It lives in the data,
  // so it renders with the board rather than sitting in the page as decoration.
  assert.match(board.note, /جروب/, 'the board does not say where feedback goes');
  assert.ok(renderBoard(board).includes(board.note), 'the note never reaches the page');
});

test('the tabs come from the data, not from the page', () => {
  for (const tab of board.tabs) {
    assert.ok(!page.includes(tab.title), `index.html hardcodes the tab title "${tab.title}"`);
  }
});

test('every tab and every item reaches the page', () => {
  const html = renderBoard(board);
  for (const tab of board.tabs) {
    assert.ok(html.includes(esc(tab.title)), `tab "${tab.title}" is missing from the render`);
    for (const item of tab.items) {
      assert.ok(html.includes(esc(item.title)), `item "${item.title}" is missing from the render`);
    }
  }
  assert.equal((html.match(/role="tab"/g) || []).length, board.tabs.length);
  assert.equal((html.match(/<li class="item/g) || []).length, board.tabs.reduce((sum, tab) => sum + tab.items.length, 0));
});

test('only the first tab is open, the rest are hidden', () => {
  const html = renderBoard(board);
  assert.equal((html.match(/<section class="panel"/g) || []).length, board.tabs.length);
  assert.equal((html.match(/ hidden>/g) || []).length, board.tabs.length - 1);
});

test('an empty tab keeps its place instead of vanishing', () => {
  const html = renderBoard({
    headline: 'x',
    note: 'y',
    tabs: [{ id: 'a', title: 'أ', hint: 'h', items: [] }, { id: 'b', title: 'ب', hint: 'h', items: [{ id: '1', title: 'بند', state: 'live' }] }],
  });
  assert.ok(html.includes('tab-a'), 'an empty tab was dropped');
  assert.equal((html.match(/role="tab"/g) || []).length, 2);
});

test('a title from the data is escaped, not injected', () => {
  const html = renderBoard({ tabs: [{ id: 'a', title: '<img src=x onerror=alert(1)>', items: [{ id: '1', title: '<script>x</script>', state: 'live' }] }] });
  assert.ok(!html.includes('<script>x</script>'));
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes('&lt;script&gt;'));
});

test('the pill is the Arabic label, and an unknown state says itself', () => {
  const html = renderBoard({
    tabs: [{ id: 'a', title: 'أ', items: [{ id: '1', title: 'بند', state: 'live' }, { id: '2', title: 'بند تاني', state: 'weird' }] }],
  });
  assert.ok(html.includes(`>${STATE_LABELS.live}<`));
  assert.ok(html.includes('>weird<'), 'an unknown state was silently swallowed');
});
