/**
 * "Is this merge in the deployed build?" - the one question the board's live tab turns on.
 *
 * It has two answers depending on what the checkout has. With full history, ancestry is exact. In a
 * shallow clone - what CI checks out, and what the first version of this got wrong - the commits are
 * not in the object database, so the ancestry call cannot answer, and the honest fallback is time: a
 * merge that happened after the deploy is not in it, and one before it may be. That direction can only
 * understate what is live, never claim something shipped that did not.
 */
export function deployed(commit, mergedAt, deploy, run) {
  if (!deploy || !deploy.commit || !commit) return false;
  if (!run(`cat-file -e ${commit}^{commit}`)) {
    return mergedAt ? Date.parse(mergedAt) <= Date.parse(deploy.deployedAt) : false;
  }
  return run(`merge-base --is-ancestor ${commit} ${deploy.commit}`);
}
