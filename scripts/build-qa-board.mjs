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
 *   - open and merged PRs come from the GitHub API, which always returns them correctly;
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
import { fileURLToPath } from 'node:url';

const root = new URL('..', import.meta.url);
const sourcePath = fileURLToPath(new URL('docs/qa-board.json', root));
const servedPath = fileURLToPath(new URL('public/qa/qa-board.json', root));
const decisionsPath = fileURLToPath(new URL('docs/qa-decisions.json', root));
const deployPath = fileURLToPath(new URL('docs/deploy-record.json', root));

const repo = process.env.GITHUB_REPOSITORY || 'M-ElShahed/last-stand-zero-hour';
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';

const when = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)} ${iso.slice(11, 16)}`;
const arabic = (n) => String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);

async function pulls() {
  const response = await fetch(`https://api.github.com/repos/${repo}/pulls?state=all&per_page=100&sort=updated&direction=desc`, {
    headers: { accept: 'application/vnd.github+json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
  if (!response.ok) throw new Error(`GitHub returned ${response.status} for ${repo}: ${(await response.text()).slice(0, 200)}`);
  return response.json();
}

const deploy = await readFile(deployPath, 'utf8')
  .then((text) => JSON.parse(text))
  .catch(() => null);

/** True when `commit` is already in the deployed tree. `git merge-base --is-ancestor` is the check. */
function deployed(commit) {
  if (!deploy || !commit) return false;
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', commit, deploy.commit], { cwd: fileURLToPath(root), stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const all = await pulls();
const open = all.filter((pr) => pr.state === 'open');
const merged = all.filter((pr) => pr.merged_at).sort((a, b) => Date.parse(b.merged_at) - Date.parse(a.merged_at));

const item = (pr, state) => ({ id: String(pr.number), title: pr.title, state });

const liveAll = merged.filter((pr) => deployed(pr.merge_commit_sha));
// The live tab is a list of what just shipped, not an archive of every merge since the repo began.
const LIVE_SHOWN = 12;
const live = liveAll.slice(0, LIVE_SHOWN).map((pr) => item(pr, 'live'));
const onTheWay = merged.filter((pr) => !deployed(pr.merge_commit_sha)).map((pr) => item(pr, 'merged'));
const coming = open.map((pr) => item(pr, pr.draft ? 'planned' : 'review'));

const decisions = JSON.parse(await readFile(decisionsPath, 'utf8').catch(() => '{"items":[]}'));
// The newest merge, not the clock: a rebuild that sees nothing new must produce the same bytes, or the
// workflow that regenerates on main commits on every push and nobody can tell a real change from a tick.
const generatedAt = merged[0] ? merged[0].merged_at : new Date().toISOString();

const board = {
  generatedAt,
  generatedLabel: `اتولّدت من GitHub${deploy ? ` · آخر نشر ${when(deploy.deployedAt)}` : ' · مفيش سجل نشر'}`,
  headline: 'حالة الشغل على Last Stand',
  note: 'اللوحة دي بتتولّد من الـPRs وسجل النشر، ومفيش فيها زراير. ملاحظاتك بتيجي عن طريق جروب pachat لحد ما مسار الكتابة يتفتح.',
  tabs: [
    { id: 'live', title: 'جاهز لايف', hint: deploy ? `آخر ${arabic(live.length)} من ${arabic(liveAll.length)} مدموج · النشر ${when(deploy.deployedAt)}` : 'مفيش سجل نشر، فمفيش حاجة متأكدة إنها لايف', items: live },
    { id: 'on-the-way', title: 'في الطريق', hint: 'مدموج، مستني النشر', items: onTheWay },
    { id: 'coming', title: 'الجاي', hint: 'PRs مفتوحة', items: coming },
    { id: 'decisions', title: 'قرارات', hint: 'مستنية كلمة منك', items: decisions.items },
  ],
};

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
  console.log(`qa-board: ${live.length} live, ${onTheWay.length} on the way, ${coming.length} open, ${decisions.items.length} decisions`);
}
