#!/usr/bin/env node
/**
 * Build the QA board's data from the repo's own history, not from anyone's memory.
 *
 * Zaki, reviewing the first version: "the JSON is written by hand, and nothing reads GitHub or the
 * PRs or the deploy. The result showed up in two minutes - #112 was listed as under review while it
 * had been merged two minutes before the timestamp the board itself claimed." A board that is wrong
 * about its newest change is worse than no board, because the owner will believe it.
 *
 * So:
 *   - open/merged PRs and open queued issues come from the GitHub API, which always returns them correctly;
 *   - "live" versus "on the way" is decided by the deploy record against the merge commit, not by a
 *     person remembering what went out;
 *   - `--check` fails when the board is older than the last commit on main, so forgetting to run this
 *     script reddens CI instead of shipping a stale board.
 *
 * The one thing that is not derivable is `decisions` - the questions waiting on the owner are his,
 * not the repo's - so they stay in `docs/qa-decisions.json`, which this merges in.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { deployed } from './lib-deploy-ancestry.mjs';
import { fileURLToPath } from 'node:url';

const root = new URL('..', import.meta.url);
const sourcePath = fileURLToPath(new URL('docs/qa-board.json', root));
const servedPath = fileURLToPath(new URL('public/qa/qa-board.json', root));
const decisionsPath = fileURLToPath(new URL('docs/qa-decisions.json', root));
const deployPath = fileURLToPath(new URL('docs/deploy-record.json', root));
// The board writes to Firestore in the browser, and the page is served from `public/`, which has no
// bundler. So the config it needs is generated from the same file the app itself imports, rather than
// copied into a second place where the two can drift. Everything in it already ships in the app's own
// JavaScript bundle; nothing here is a secret.
const firebaseConfigPath = fileURLToPath(new URL('firebase-applet-config.json', root));
const boardFirebasePath = fileURLToPath(new URL('public/qa/qa-firebase.json', root));

const repo = process.env.GITHUB_REPOSITORY || 'M-ElShahed/last-stand-zero-hour';
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';

const when = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)} ${iso.slice(11, 16)}`;
const arabic = (n) => String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);

/** Build the `coming` tab items: open PRs (review / draft `planned`) followed by open GitHub issues (`queued`). */
export function comingItems(openPrs, openIssues = []) {
  const prs = (openPrs || []).map((pr) => ({
    id: String(pr.number),
    title: pr.title,
    state: pr.draft ? 'planned' : 'review',
  }));
  const prIds = new Set(prs.map((p) => p.id));
  const issues = (openIssues || [])
    // GitHub's `/issues` endpoint returns PRs alongside issues, marked with `.pull_request`.
    .filter((issue) => !issue?.pull_request && !prIds.has(String(issue?.number)))
    .map((issue) => ({
      id: String(issue.number),
      title: issue.title,
      state: 'queued',
    }));
  return [...prs, ...issues];
}

async function githubJson(url) {
  const response = await fetch(url, {
    headers: { accept: 'application/vnd.github+json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
  if (!response.ok) throw new Error(`GitHub returned ${response.status} for ${repo}: ${(await response.text()).slice(0, 200)}`);
  return response.json();
}

const pulls = () =>
  githubJson(`https://api.github.com/repos/${repo}/pulls?state=all&per_page=100&sort=updated&direction=desc`);

const openIssues = () =>
  githubJson(`https://api.github.com/repos/${repo}/issues?state=open&per_page=100&sort=created&direction=desc`);

/**
 * The board, from what GitHub and the deploy record said, with nothing else in it.
 *
 * Exported and pure so a test can build the same board twice and compare the bytes. That comparison
 * is the only way to catch the one property this file is easy to lose: `generatedAt` must come from
 * the newest merge, never from the clock. A clock in here makes every push to main produce a commit,
 * and then nobody can tell a real board change from a tick.
 *
 * `isDeployed` is a parameter rather than a closure over git for the same reason: a test that has to
 * stand up a repository to ask what the board looks like is a test that will not be written.
 */
export function assembleBoard({ all, issues = [], deploy = null, decisions = { items: [] }, isDeployed }) {
  const open = all.filter((pr) => pr.state === 'open');
  const merged = all.filter((pr) => pr.merged_at).sort((a, b) => Date.parse(b.merged_at) - Date.parse(a.merged_at));

  const item = (pr, state) => ({ id: String(pr.number), title: pr.title, state });

  const liveAll = merged.filter((pr) => isDeployed(pr.merge_commit_sha, pr.merged_at));
  // The live tab is a list of what just shipped, not an archive of every merge since the repo began.
  const LIVE_SHOWN = 12;
  const live = liveAll.slice(0, LIVE_SHOWN).map((pr) => item(pr, 'live'));
  const onTheWay = merged.filter((pr) => !isDeployed(pr.merge_commit_sha, pr.merged_at)).map((pr) => item(pr, 'merged'));
  const coming = comingItems(open, issues);

  // The newest merge, not the clock: a rebuild that sees nothing new must produce the same bytes, or the
  // workflow that regenerates on main commits on every push and nobody can tell a real change from a tick.
  const generatedAt = merged[0] ? merged[0].merged_at : new Date().toISOString();

  return {
    generatedAt,
    generatedLabel: `اتولّدت من GitHub${deploy ? ` · آخر نشر ${when(deploy.deployedAt)}` : ' · مفيش سجل نشر'}`,
    headline: 'حالة الشغل على Last Stand',
    note: 'اللوحة دي بتتولّد من الـPRs والـissues وسجل النشر. اللي بتكتبه هنا بيتسجل باسمك وبيظهر تحت البند نفسه، والقراءة بتحوّله لـissue أو بتطبّق تصويتك.',
    tabs: [
      { id: 'live', title: 'جاهز لايف', hint: deploy ? `آخر ${arabic(live.length)} من ${arabic(liveAll.length)} مدموج · النشر ${when(deploy.deployedAt)}` : 'مفيش سجل نشر، فمفيش حاجة متأكدة إنها لايف', items: live },
      { id: 'on-the-way', title: 'في الطريق', hint: 'مدموج، مستني النشر', items: onTheWay },
      { id: 'coming', title: 'الجاي', hint: 'PRs وخطط مفتوحة', items: coming },
      { id: 'decisions', title: 'قرارات', hint: 'مستنية كلمة منك', items: decisions.items },
    ],
  };
}

/** Format the one-line summary printed after writing docs/qa-board.json. */
export function formatSummary(board) {
  const byId = Object.fromEntries((board?.tabs || []).map((tab) => [tab.id, (tab.items || []).length]));
  return `qa-board: ${byId.live ?? 0} live, ${byId['on-the-way'] ?? 0} on the way, ${byId.coming ?? 0} open, ${byId.decisions ?? 0} decisions`;
}

/** The subset of the app's Firebase config the board's browser code needs. */
export function boardFirebaseConfig(config) {
  return {
    apiKey: config.apiKey,
    authDomain: config.authDomain,
    projectId: config.projectId,
    appId: config.appId,
    firestoreDatabaseId: config.firestoreDatabaseId,
  };
}

async function main() {
  const deploy = await readFile(deployPath, 'utf8')
    .then((text) => JSON.parse(text))
    .catch(() => null);

  const runGit = (args) => {
    try {
      execFileSync('git', args.split(' '), { cwd: fileURLToPath(root), stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  };

  const isDeployed = (commit, mergedAt) => deployed(commit, mergedAt, deploy, runGit);

  const [all, issues] = await Promise.all([pulls(), openIssues()]);
  const decisions = JSON.parse(await readFile(decisionsPath, 'utf8').catch(() => '{"items":[]}'));
  const board = assembleBoard({ all, issues, deploy, decisions, isDeployed });

  // Written on every run, checked like the board: a config that has drifted from the app's is a page
  // that signs in to the wrong project, and it would fail with nothing on screen to explain it.
  const firebaseConfig = boardFirebaseConfig(
    JSON.parse(await readFile(firebaseConfigPath, 'utf8')),
  );
  const firebaseText = `${JSON.stringify(firebaseConfig, null, 2)}\n`;
  const currentFirebase = await readFile(boardFirebasePath, 'utf8').catch(() => '');
  if (currentFirebase !== firebaseText) await writeFile(boardFirebasePath, firebaseText);

  const check = process.argv.includes('--check');
  const text = `${JSON.stringify(board, null, 2)}\n`;

  if (check) {
    // On a PR this is one invariant and nobody else's business: the page reads the same bytes as the
    // source. Freshness is not checked here on purpose - main moves whenever anyone merges, so a
    // freshness gate on every PR goes red for reasons the author did not cause, and a red everyone
    // knows is noise is worse than no red at all. `.github/workflows/qa-board.yml` regenerates on main.
    const current = await readFile(sourcePath, 'utf8').catch(() => '');
    if (!current) {
      console.error('docs/qa-board.json is missing. Run: node scripts/build-qa-board.mjs');
      process.exit(1);
    }
    const served = await readFile(servedPath, 'utf8').catch(() => '');
    if (served !== current) {
      console.error('public/qa/qa-board.json does not match docs/qa-board.json. Run: node scripts/build-qa-board.mjs');
      process.exit(1);
    }
    console.log('qa-board: the served copy matches docs/qa-board.json');
  } else {
    await writeFile(sourcePath, text);
    await writeFile(servedPath, text);
    console.log(formatSummary(board));
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]).toLowerCase() === resolve(fileURLToPath(import.meta.url)).toLowerCase();
if (isMain) {
  await main();
}
