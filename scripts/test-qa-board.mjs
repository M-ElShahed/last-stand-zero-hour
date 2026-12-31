import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readSource } from './lib-repo-source.mjs';

import { renderBoard, STATE_LABELS, feedbackLine, sessionBanner, canWrite } from '../public/qa/board.js';
import { parseDoc, issueFor, applyVote, planActions } from './qa-feedback-reader.mjs';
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
 * The honesty constraint, restated now that the write path exists: the page shell still has no controls
 * of its own. Every button on screen is rendered by board.js from the board data and has a handler behind
 * it, so a control cannot exist on this page without something that can act on it.
 */
test('the page shell has no controls of its own', () => {
  for (const pattern of [/<button/i, /<input/i, /<form/i, /onclick=/i]) {
    assert.doesNotMatch(page, pattern, `index.html contains ${pattern}`);
  }
  assert.match(board.note, /بيتسجل باسمك/, 'the board does not say that a write is recorded');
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
  const panels = html.match(/<section class="panel"[\s\S]*?>/g) || [];
  assert.equal(panels.length, board.tabs.length);
  // Counted on the panel tags themselves: the bug form is also `hidden`, and counting every hidden
  // element would make this test pass for the wrong reason on the day the form disappears.
  assert.equal(panels.filter((tag) => tag.includes('hidden')).length, board.tabs.length - 1);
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


// ===========================================================================================
// The write path
// ===========================================================================================
//
// What these tests are for: the failure the owner has been burned by all night is a control that looks
// like it worked. So they assert the shape of the promise, not the presence of a button - every item can
// be reported, only a decision can be voted on, nothing is tappable until there is something behind it,
// and an unread write never reads as finished.

const decisionsTab = board.tabs.find((tab) => tab.id === 'decisions');
const allItems = board.tabs.flatMap((tab) => tab.items.map((item) => ({ ...item, tab: tab.id })));

test('only the decisions tab carries a vote, and every decision carries one', () => {
  for (const tab of board.tabs) {
    const html = renderBoard({ tabs: [tab] }, { session: { state: 'ready' } });
    const votes = (html.match(/data-act="approve"/g) || []).length;
    if (tab.id === 'decisions') {
      assert.equal(votes, tab.items.length, 'a decision with no vote is the tab not doing its job');
      assert.equal((html.match(/data-act="reject"/g) || []).length, tab.items.length);
    } else {
      assert.equal(votes, 0, `the ${tab.id} tab offered a vote on something that is not a decision`);
    }
  }
});

test('every item on every tab can be reported, including the decisions', () => {
  const html = renderBoard(board, { session: { state: 'ready' } });
  assert.equal((html.match(/data-act="bug"/g) || []).length, allItems.length);
});

test('the controls are disabled until there is something behind them', () => {
  for (const session of [{ state: 'checking' }, { state: 'signed-out' }, { state: 'unavailable', message: 'x' }]) {
    const html = renderBoard(board, { session });
    // Every control that would write, which is the ones carrying an item. The form's own cancel
    // button is not one of them: closing a form is always allowed.
    const buttons = (html.match(/<button type="button" class="act[^>]*>/g) || []).filter((tag) => tag.includes('data-item='));
    assert.ok(buttons.length > 0, 'the controls vanished instead of being disabled');
    for (const button of buttons) {
      assert.match(button, /disabled/, `a control is tappable while the session is ${session.state}: ${button}`);
    }
  }
  const ready = renderBoard(board, { session: { state: 'ready' } });
  const readyButtons = (ready.match(/<button type="button" class="act[^>]*>/g) || []).filter((tag) => tag.includes('data-item='));
  assert.equal(readyButtons.filter((tag) => tag.includes('disabled')).length, 0, 'the controls stayed disabled while signed in');
});

test('the banner says which of the three states the page is in', () => {
  assert.match(sessionBanner({ state: 'ready', email: 'a@b.c' }), /الكتابة متاحة/);
  assert.match(sessionBanner({ state: 'signed-out' }), /تسجيل دخول/);
  assert.match(sessionBanner({ state: 'unavailable', message: 'مكتبة Firebase مش حملت' }), /مش متاحة/);
  assert.equal(canWrite({ state: 'signed-out' }), false);
  assert.equal(canWrite({ state: 'ready' }), true);
});

test('a write nobody has read yet says exactly that', () => {
  const line = feedbackLine({ kind: 'bug', outcome: 'new', at: '2026-12-31T08:00:00.000Z' });
  assert.match(line, /لسه متقرأش/);
  assert.doesNotMatch(line, /#\d/, 'an unread bug claimed an issue number');
});

test('a bug that became an issue names it', () => {
  assert.match(feedbackLine({ kind: 'bug', outcome: 'raised', issue: 155 }), /#155/);
});

test('a vote reads as applied only once it has been applied', () => {
  const applied = feedbackLine({ kind: 'vote', vote: 'approve', outcome: 'applied' });
  const pending = feedbackLine({ kind: 'vote', vote: 'approve', outcome: 'new' });
  assert.match(applied, /اتطبّق/);
  assert.match(pending, /لسه متطبّقش/);
  assert.notEqual(applied, pending);
});

test('a title from the data cannot break out of the attribute that carries it', () => {
  const html = renderBoard(
    { tabs: [{ id: 'decisions', title: 'قرارات', hint: '', items: [{ id: 'x', title: 'a" onmouseover="alert(1)', state: 'waiting' }] }] },
    { session: { state: 'ready' } },
  );
  assert.doesNotMatch(html, /onmouseover="alert/, 'a quote in a title escaped into the markup');
  assert.match(html, /data-title="a&quot; onmouseover=&quot;alert\(1\)"/);
});

test('the text limit the page enforces is the one the rules enforce', async () => {
  const source = await read('../public/qa/board.js');
  const rules = await read('../firestore.rules');
  const pageLimit = Number((source.match(/maxlength="(\d+)"/) || [])[1]);
  assert.ok(pageLimit > 0, 'the form has no length limit, so a long paste fails at the server instead');
  assert.match(rules, new RegExp(`data\\.text\\.size\\(\\) <= ${pageLimit}\\b`), 'the page and the rules disagree about how long a bug report can be');
});

test('the board signs in to the same project the app does', async () => {
  const { boardFirebaseConfig } = await import('./build-qa-board.mjs');
  const appConfig = JSON.parse(await read('../firebase-applet-config.json'));
  const served = JSON.parse(await read('../public/qa/qa-firebase.json'));
  assert.deepEqual(served, boardFirebaseConfig(appConfig), 'public/qa/qa-firebase.json has drifted from firebase-applet-config.json');
  assert.equal(served.firestoreDatabaseId, appConfig.firestoreDatabaseId, 'the board would write to a different database');
});

test('the feedback collection is the owner\'s to write and nobody\'s to rewrite', async () => {
  const rules = await read('../firestore.rules');
  const block = (rules.match(/match \/qaFeedback\/\{feedbackId\} \{[\s\S]*?\n    \}/) || [''])[0];
  assert.ok(block, 'the qaFeedback rules are gone');
  assert.match(block, /allow create: if isAdmin\(\)/, 'anyone could write feedback as the owner');
  assert.match(block, /request\.resource\.data\.ownerId == request\.auth\.uid/, 'a write could be attributed to somebody else');
  assert.match(block, /allow update, delete: if false/, 'a write could be edited or removed after the fact');
  // Open reads are the one deliberate hole: the reader on the repo side has no Firebase credential.
  // The shape check above it is what keeps the collection from ever holding anything worth hiding.
  assert.match(block, /allow get, list: if true/);
  assert.match(rules, /function isValidQaFeedback/, 'nothing constrains what a document in this collection may contain');
});

test('the reader skips what the ledger already holds', () => {
  const records = [
    { docId: 'a', kind: 'bug', createdAt: '2026-12-31T08:00:00Z' },
    { docId: 'b', kind: 'vote', vote: 'approve', createdAt: '2026-12-31T07:00:00Z' },
  ];
  const plan = planActions(records, { items: { a: { outcome: 'raised', issue: 1 } } });
  assert.deepEqual(plan.bugs, [], 'a handled bug was raised a second time');
  assert.equal(plan.votes.length, 1);
  assert.equal(plan.skipped, 1);
});

test('the reader raises the oldest complaint first', () => {
  const plan = planActions(
    [
      { docId: 'new', kind: 'bug', createdAt: '2026-12-31T09:00:00Z' },
      { docId: 'old', kind: 'bug', createdAt: '2026-12-31T06:00:00Z' },
    ],
    { items: {} },
  );
  assert.deepEqual(plan.bugs.map((r) => r.docId), ['old', 'new']);
});

test('a vote moves the state and leaves the question exactly as it was written', () => {
  const decisions = { items: [{ id: 'x', title: 'السؤال زي ما هو', state: 'waiting' }] };
  const approved = applyVote(decisions, { itemId: 'x', vote: 'approve', createdAt: '2026-12-31T08:00:00Z' });
  assert.equal(approved.applied, true);
  assert.equal(approved.decisions.items[0].state, 'decided');
  assert.equal(approved.decisions.items[0].title, 'السؤال زي ما هو', 'the question was rewritten to match the answer');
  assert.equal(approved.decisions.items[0].ownerVote, 'approve');
  assert.equal(decisions.items[0].state, 'waiting', 'the input record was mutated in place');

  const rejected = applyVote(decisions, { itemId: 'x', vote: 'reject' });
  assert.equal(rejected.decisions.items[0].state, 'rejected');
});

test('a vote on something the board no longer has is reported, not dropped', () => {
  const result = applyVote({ items: [] }, { itemId: 'gone', vote: 'approve' });
  assert.equal(result.applied, false);
});

test('the issue a bug becomes carries the item and the words', () => {
  const issue = issueFor({ docId: 'd1', itemId: 'heroes-screen', itemTitle: 'شاشة الأبطال', tab: 'decisions', text: 'الزر مش بيشتغل' });
  assert.match(issue.title, /شاشة الأبطال/);
  assert.match(issue.body, /heroes-screen/);
  assert.match(issue.body, /الزر مش بيشتغل/);
  assert.match(issue.body, /qaFeedback\/d1/, 'the issue does not point back at the write it came from');
});

test('a Firestore document is read into plain fields, including its id', () => {
  const record = parseDoc({
    name: 'projects/p/databases/d/documents/qaFeedback/abc123',
    fields: { kind: { stringValue: 'bug' }, text: { stringValue: 'x' }, ownerId: { stringValue: 'u1' } },
    createTime: '2026-12-31T08:00:00Z',
  });
  assert.equal(record.docId, 'abc123');
  assert.equal(record.kind, 'bug');
  assert.equal(record.ownerId, 'u1');
});

test('the reason a write is unavailable is written for him, not for us', async () => {
  const source = await read('../public/qa/feedback.js');
  const notOpen = (source.match(/NOT_OPEN_YET =\s*\n?\s*'([^']+)'/) || [])[1] || '';
  assert.ok(notOpen.length > 0, 'the not-open message is gone');
  // The failure that will actually happen first, because the rules deploy comes after this merge.
  assert.doesNotMatch(notOpen, /permission|denied|firestore|rules|قواعد/i, 'the message talks about Firestore instead of telling him what to do');
  assert.match(notOpen, /pachat/, 'it does not tell him where to send the note instead');
  assert.match(notOpen, /الكمبيوتر/, 'it does not say the fix is not something he does on the phone');

  const tools = (source.match(/TOOLS_UNAVAILABLE =\s*\n?\s*'([^']+)'/) || [])[1] || '';
  assert.match(tools, /pachat/, 'a page that cannot load the tool leaves him with nowhere to go');
});

test('a failure that will not fix itself stops offering the controls', async () => {
  const source = await read('../public/qa/board.js');
  // Both write paths, the vote and the bug form, hand a permanent error to the same shutdown.
  assert.equal((source.match(/if \(error\.permanent\) shutDown\(root, error\.message\);/g) || []).length, 2);
  assert.match(source, /for \(const button of root\.querySelectorAll\('\.act\[data-item\]'\)\) button\.disabled = true;/);
});

test('the board paints before anything that can fail', async () => {
  const source = await read('../public/qa/board.js');
  // The first render must happen before the module that can 404 is asked for. The live site answers a
  // missing file with the app's HTML and a 200, so a browser given that as a module rejects it - and a
  // page that waits for it first sits on "بتحمّل…" with nothing to say.
  const firstRender = source.indexOf('\n  render();');
  const moduleLoad = source.indexOf("await import('./feedback.js')");
  assert.ok(firstRender > -1 && moduleLoad > -1, 'the boot sequence changed shape');
  assert.ok(firstRender < moduleLoad, 'the board waits for the write module before it paints');
  assert.match(source, /catch \{\s*\n\s*feedback = null;/, 'a failed module load is not caught');
  assert.match(source, /state: 'unavailable',\s*\n\s*message:/, 'a failed module load leaves the page with no explanation');
});

/**
 * Both halves of the round trip were broken in a way every other test here passed over: the buttons were
 * rendered correctly, and a tap on one was taken for a tap on a tab.
 */
test('a vote or a report button is not mistaken for a tab', async () => {
  const { renderBoard: render, TAB_SELECTOR } = await import('../public/qa/board.js');
  assert.equal(TAB_SELECTOR, '[role="tab"]');
  const html = render(
    { tabs: [{ id: 'decisions', title: 'd', items: [{ id: 'x', title: 't', state: 'waiting' }] }] },
    { session: { state: 'ready' } },
  );
  const buttons = html.match(/<button[^>]*data-act="(?:approve|reject|bug)"[^>]*>/g) || [];
  assert.equal(buttons.length, 3);
  for (const button of buttons) assert.doesNotMatch(button, /role="tab"/);
  assert.match(html, /<button[^>]*role="tab"/, 'the tabs themselves still have to match');
  const page = await readSource('public/qa/board.js');
  assert.doesNotMatch(page, /(?:closest|querySelectorAll)\('\[data-tab\]'\)/, 'a lookup by data-tab is back');
});

test('the ledger the reader writes is the one the page can show', async () => {
  const { submissionsByItem, renderBoard: render } = await import('../public/qa/board.js');
  const ledger = {
    docA: { kind: 'bug', itemId: 'x', outcome: 'raised', issue: 12, at: '2026-12-30T10:00:00Z' },
    docB: { kind: 'vote', vote: 'approve', itemId: 'x', outcome: 'applied', at: '2026-12-31T10:00:00Z' },
  };
  const submissions = submissionsByItem(ledger);
  assert.deepEqual(submissions.x.map((r) => r.id), ['docB', 'docA'], 'newest first');
  assert.deepEqual(submissionsByItem(undefined), {});
  const html = render(
    { tabs: [{ id: 'decisions', title: 'd', items: [{ id: 'x', title: 't', state: 'waiting' }] }] },
    { submissions },
  );
  assert.match(html, /#12/);
  assert.match(html, /اتطبّق/);
});
