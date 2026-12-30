#!/usr/bin/env node
/**
 * Write what is live, from Cloud Run, as part of deploying rather than from anyone's memory.
 *
 * "What is live" used to be an investigation: read strings out of the served bundle and compare them
 * with what you thought had merged. That is how a deploy that had gone through at 18:46 was still being
 * described as blocked. The board needs one fact to answer it - the commit the running revision was
 * built from - and Cloud Run already knows it.
 *
 * Run it after a deploy, from wherever the deploy ran:
 *   npm run deploy:record
 *   gcloud run services describe last-stand-action --region europe-west2 --project macro-ruler-3lhpf
 *
 * The revision's commit comes from its `commit-sha` label when there is one. Cloud Shell deploys do not
 * set it - every revision on this service carries only `managed-by`, `nonce` and the serving labels -
 * so the script also takes an explicit `--commit <sha>`, and refuses when it has neither. A guessed
 * commit here silently rewrites the board's live tab, which is worse than a board that says it does not
 * know.
 */
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const SERVICE = 'last-stand-action';
export const REGION = 'europe-west2';
export const PROJECT = 'macro-ruler-3lhpf';

/** The parts of `gcloud run services describe ... --format=json` this needs, from a parsed object. */
export function readDeployRecord(service, explicitCommit = null) {
  const revision = service?.status?.latestReadyRevisionName;
  if (!revision) throw new Error('the service has no ready revision, so nothing is deployed');
  const labels = service?.spec?.template?.metadata?.labels ?? {};
  const commit = explicitCommit || labels['commit-sha'] || labels['gcb-trigger-commit'] || null;
  if (!commit) {
    throw new Error(
      `revision ${revision} carries no commit label, and no --commit was given; refusing to guess what is live. ` +
        'Cloud Shell deploys do not set the label: pass the commit that was deployed.'
    );
  }
  const deployedAt = service?.status?.conditions?.find((c) => c.type === 'Ready')?.lastTransitionTime ?? null;
  if (!deployedAt) throw new Error(`revision ${revision} has no ready timestamp`);
  return { service: SERVICE, region: REGION, revision, commit, deployedAt, source: 'cloud-run' };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];

if (isMain) {
  const flag = process.argv.indexOf('--commit');
  const explicitCommit = flag !== -1 ? process.argv[flag + 1] : null;
  const raw = execFileSync(
    'gcloud',
    ['run', 'services', 'describe', SERVICE, '--region', REGION, '--project', PROJECT, '--format=json'],
    { encoding: 'utf8' }
  );
  const record = readDeployRecord(JSON.parse(raw), explicitCommit);
  const path = fileURLToPath(new URL('../docs/deploy-record.json', import.meta.url));
  await writeFile(path, `${JSON.stringify({ _why: 'What is live, and since when. Written by scripts/record-deploy.mjs after a deploy, from Cloud Run. The board decides live versus on-the-way by asking whether a merge commit is an ancestor of the commit named here.', ...record }, null, 2)}\n`);
  console.log(`deploy record: ${record.revision} at ${record.commit} since ${record.deployedAt}`);
}
