import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readSource } from './lib-repo-source.mjs';

import { renderBoard, STATE_LABELS } from '../public/qa/board.js';
import { assembleBoard, comingItems } from '../scripts/build-qa-board.mjs';

// Through the harness, like every other test: one way to read source, so a Windows checkout and a
// Linux one fail in the same place when a path is wrong.
const read = (path) => readSource(path.replace(/^\.\.\//, ''));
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
  assert.equal(
    (html.match(/<li class="item state-/g) || []).length,
    board.tabs.reduce((sum, tab) => sum + tab.items.length, 0),
    'an empty tab must not add an item, and a full tab must not lose one'
  );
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

/**
 * The live tab turns on one question: is this merge in the deployed build? Getting it wrong in the
 * "everything is live" direction is the expensive mistake, so the fallback for a shallow clone is
 * allowed to understate and never to overstate.
 */
const ancestry = await import('./lib-deploy-ancestry.mjs');
const deploy = { commit: 'e6e9a60', deployedAt: '2026-12-30T18:47:35Z' };

test('with full history, ancestry decides', () => {
  const inHistory = (args) => args.startsWith('cat-file') || args === 'merge-base --is-ancestor abc123 e6e9a60';
  const notInHistory = (args) => args.startsWith('cat-file');
  // The commit is present and is an ancestor: live, even though its merge time would also say so.
  assert.equal(ancestry.deployed('abc123', '2026-12-30T10:00:00Z', deploy, inHistory), true);
  // The commit is present and is NOT an ancestor: not live, whatever the clock says.
  assert.equal(ancestry.deployed('abc123', '2026-12-30T10:00:00Z', deploy, notInHistory), false);
});

test('in a shallow clone, time decides and it can only understate', () => {
  const noHistory = () => false;
  assert.equal(ancestry.deployed('abc123', '2026-12-30T10:00:00Z', deploy, noHistory), true, 'merged before the deploy');
  assert.equal(ancestry.deployed('abc123', '2026-12-30T22:00:00Z', deploy, noHistory), false, 'merged after the deploy is never live');
});

test('no deploy record means nothing is live, whatever the history says', () => {
  assert.equal(ancestry.deployed('abc123', '2026-12-30T10:00:00Z', null, () => true), false);
});

test('the deploy record is read from Cloud Run, and refuses to guess', async () => {
  const { readDeployRecord } = await import('./record-deploy.mjs');
  const record = readDeployRecord({
    status: {
      latestReadyRevisionName: 'last-stand-action-00069-279',
      conditions: [{ type: 'Ready', lastTransitionTime: '2026-12-30T18:47:35Z' }],
    },
    spec: { template: { metadata: { labels: { 'commit-sha': 'e6e9a60' } } } },
  });
  assert.equal(record.commit, 'e6e9a60');
  assert.equal(record.deployedAt, '2026-12-30T18:47:35Z');
  assert.equal(record.revision, 'last-stand-action-00069-279');

  // Cloud Shell deploys set no label, so the commit can be passed explicitly - and is still never guessed.
  assert.equal(
    readDeployRecord({ status: { latestReadyRevisionName: 'r1', conditions: [{ type: 'Ready', lastTransitionTime: 'x' }] }, spec: { template: { metadata: { labels: {} } } } }, 'def84bd').commit,
    'def84bd'
  );
  assert.throws(
    () => readDeployRecord({ status: { latestReadyRevisionName: 'r1', conditions: [{ type: 'Ready', lastTransitionTime: 'x' }] }, spec: { template: { metadata: { labels: {} } } } }),
    /no commit label/,
    'a revision with no commit must fail loudly: a guessed commit rewrites the live tab'
  );
  assert.throws(() => readDeployRecord({ status: {} }), /no ready revision/);
});

test('the coming tab lists open PRs and open queued issues without duplicating PRs', async () => {
  const { comingItems } = await import('./build-qa-board.mjs');
  const openPrs = [
    { number: 116, title: 'Generated floor tile', draft: true },
    { number: 131, title: 'Mini-boss spawn fix', draft: false },
  ];
  const openIssues = [
    { number: 131, title: 'Mini-boss spawn fix', pull_request: { url: '...' } },
    { number: 128, title: 'Mini-boss: queued task' },
    { number: 129, title: 'Hero gate cards: queued task' },
  ];
  assert.deepEqual(comingItems(openPrs, openIssues), [
    { id: '116', title: 'Generated floor tile', state: 'planned' },
    { id: '131', title: 'Mini-boss spawn fix', state: 'review' },
    { id: '128', title: 'Mini-boss: queued task', state: 'queued' },
    { id: '129', title: 'Hero gate cards: queued task', state: 'queued' },
  ]);
  for (const row of comingItems(openPrs, openIssues)) {
    assert.ok(STATE_LABELS[row.state], `coming state ${row.state} must have a label`);
  }
});

/**
 * The generator has to be idempotent, and the property is one line away from being lost.
 *
 * `generatedAt` comes from the newest merge rather than from the clock, so that a run which sees
 * nothing new writes nothing. Put a `new Date()` back in and every push to main commits a board that
 * changed only its timestamp, and after a week nobody can tell a real board change from a tick. The
 * workflow's history check cannot see this: it compares the board on HEAD with the board before the
 * push, and a timestamp-only change moves both.
 */
const FIXTURE = {
  all: [
    { number: 12, state: 'open', title: 'open one', merged_at: null, draft: false },
    { number: 11, state: 'closed', title: 'merged newer', merged_at: '2026-12-31T01:00:00Z', merge_commit_sha: 'bbb' },
    { number: 10, state: 'closed', title: 'merged older', merged_at: '2026-12-30T22:00:00Z', merge_commit_sha: 'aaa' },
  ],
  issues: [{ number: 20, title: 'queued issue' }],
  deploy: { deployedAt: '2026-12-30T23:00:00Z', revision: 'rev-1', commit: 'aaa' },
  decisions: { items: [{ id: 'one', question: '؟', status: 'waiting' }] },
  isDeployed: (commit) => commit === 'aaa',
};

const serialise = (board) => `${JSON.stringify(board, null, 2)}\n`;

test('the same inputs build the same board, twice', () => {
  const first = serialise(assembleBoard(FIXTURE));
  const second = serialise(assembleBoard(FIXTURE));
  assert.equal(second, first);
});

test('the board is dated by its newest merge, not by the clock', () => {
  const built = assembleBoard(FIXTURE);
  assert.equal(built.generatedAt, '2026-12-31T01:00:00Z');
  // The clock moved between the two builds above; the board did not. This is the assertion a
  // `new Date()` in `generatedAt` cannot pass, whatever the millisecond happens to be.
  assert.notEqual(built.generatedAt, new Date().toISOString().replace(/\.\d{3}Z$/, '.000Z'));
});

test('two builds a moment apart are byte-identical', async () => {
  const first = serialise(assembleBoard(FIXTURE));
  await new Promise((resolve) => setTimeout(resolve, 5));
  const second = serialise(assembleBoard(FIXTURE));
  assert.equal(second, first, 'a rebuild that sees nothing new must produce the same bytes');
});

test('the fixture exercises every tab and formats the CLI summary without throwing', async () => {
  const { formatSummary } = await import('./build-qa-board.mjs');
  const built = assembleBoard(FIXTURE);
  const byId = Object.fromEntries(built.tabs.map((tab) => [tab.id, tab.items.length]));
  assert.deepEqual(byId, { live: 1, 'on-the-way': 1, coming: 2, decisions: 1 });
  assert.equal(formatSummary(built), 'qa-board: 1 live, 1 on the way, 2 open, 1 decisions');
});
