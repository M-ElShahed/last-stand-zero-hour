#!/usr/bin/env node
/**
 * Read the owner's QA-board feedback and turn it into work.
 *
 * The board writes to Firestore. Nothing on the repo side has a Firebase credential, so this reads the
 * collection through the public REST API - which is why `qaFeedback` is the one collection with open
 * reads: it is built to hold nothing that would need protecting (a board item id, a vote, or a sentence
 * the owner wrote about his own product), and the rules refuse any document with a field beyond that
 * shape. Writing it is still admin-only.
 *
 * What it does with a write:
 *   - a bug becomes a GitHub issue, so it enters the same queue as everything else;
 *   - a vote is applied to docs/qa-decisions.json, because "mark it decided" is the thing the owner
 *     asked for and routing it through another message would be the same delay he complained about.
 * Both are recorded in docs/qa-feedback-status.json, which the board reads at page load to show him
 * what happened to what he sent.
 *
 * A write is never marked done twice: the status file is the ledger, keyed by the Firestore document id.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('..', import.meta.url);
const firebasePath = fileURLToPath(new URL('public/qa/qa-firebase.json', root));
const statusPath = fileURLToPath(new URL('docs/qa-feedback-status.json', root));
const decisionsPath = fileURLToPath(new URL('docs/qa-decisions.json', root));

const repo = process.env.GITHUB_REPOSITORY || 'M-ElShahed/last-stand-zero-hour';
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';

/** Turn one Firestore REST document into a plain object. */
export function parseDoc(doc) {
  const fields = doc?.fields || {};
  const value = (v) => {
    if (!v || typeof v !== 'object') return undefined;
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('booleanValue' in v) return v.booleanValue;
    if ('timestampValue' in v) return v.timestampValue;
    return undefined;
  };
  const out = {};
  for (const [key, v] of Object.entries(fields)) out[key] = value(v);
  const id = String(doc?.name || '').split('/').pop();
  return { ...out, docId: id, createTime: doc?.createTime };
}

/** The GitHub issue a bug report becomes. Pure, so a test can read it without the network. */
export function issueFor(record) {
  const where = record.tab === 'decisions' ? 'قرار' : 'بند';
  const title = `[اللوحة] ${record.itemTitle}`.slice(0, 240);
  const body = [
    `**${where}:** ${record.itemTitle}`,
    `**id:** \`${record.itemId}\` · **تاب:** \`${record.tab}\``,
    '',
    record.text || '',
    '',
    `— من لوحة المتابعة، كتبها صاحب المشروع بنفسه (${record.createdAt || record.createTime || ''}).`,
    `doc: \`qaFeedback/${record.docId}\``,
  ].join('\n');
  return { title, body };
}

/**
 * Apply a vote to the decisions record.
 *
 * Only `state` and the attribution move; the question itself is left exactly as it was written, because
 * the record is what the owner answered, and rewriting his question to match his answer is the failure
 * this whole board exists to avoid.
 */
export function applyVote(decisions, record) {
  const items = Array.isArray(decisions?.items) ? decisions.items : [];
  const index = items.findIndex((item) => String(item.id) === String(record.itemId));
  if (index === -1) return { decisions, applied: false };
  const next = { ...items[index] };
  next.state = record.vote === 'approve' ? 'decided' : 'rejected';
  next.ownerVote = record.vote;
  next.decidedAt = record.createdAt || record.createTime || new Date().toISOString();
  next.via = 'board';
  const updated = { ...decisions, items: [...items.slice(0, index), next, ...items.slice(index + 1)] };
  return { decisions: updated, applied: true };
}

/**
 * Decide what to do with what was read, without doing it.
 *
 * `status.items` is the ledger: anything already in it has been acted on and is skipped, so a run that
 * is interrupted halfway can be re-run without opening the same issue twice.
 */
export function planActions(records, status) {
  const done = (status && status.items) || {};
  const plan = { bugs: [], votes: [], skipped: 0 };
  for (const record of records) {
    if (!record.docId || done[record.docId]) {
      plan.skipped += 1;
      continue;
    }
    if (record.kind === 'bug') plan.bugs.push(record);
    else if (record.kind === 'vote') plan.votes.push(record);
    else plan.skipped += 1;
  }
  // Oldest first: the owner's first complaint should not be the last one looked at.
  const byTime = (a, b) => String(a.createdAt || a.createTime || '').localeCompare(String(b.createdAt || b.createTime || ''));
  plan.bugs.sort(byTime);
  plan.votes.sort(byTime);
  return plan;
}

async function fetchFeedback(config) {
  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/${encodeURIComponent(config.firestoreDatabaseId)}/documents/qaFeedback`;
  const url = `${base}?key=${encodeURIComponent(config.apiKey)}&pageSize=100`;
  const response = await fetch(url);
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    // 403 here is not a mystery: it means the qaFeedback rules in firestore.rules have not been
    // published yet, so nothing is readable - not even a collection that is open on purpose.
    const hint =
      response.status === 403
        ? ' - the qaFeedback rules are not published yet. Deploy firestore.rules; until then neither half of the write path can work.'
        : '';
    throw new Error(`Firestore ${response.status}${hint}: ${detail}`);
  }
  const body = await response.json();
  return (body.documents || []).map(parseDoc);
}

async function createIssue(issue) {
  const response = await fetch(`https://api.github.com/repos/${repo}/issues`, {
    method: 'POST',
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(issue),
  });
  if (!response.ok) throw new Error(`GitHub ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return response.json();
}

async function main() {
  const config = JSON.parse(await readFile(firebasePath, 'utf8'));
  const status = await readFile(statusPath, 'utf8')
    .then((text) => JSON.parse(text))
    .catch(() => ({ items: {} }));
  status.items = status.items || {};

  const records = await fetchFeedback(config);
  const plan = planActions(records, status);

  let decisions = await readFile(decisionsPath, 'utf8')
    .then((text) => JSON.parse(text))
    .catch(() => ({ items: [] }));
  let decisionsChanged = false;

  for (const record of plan.bugs) {
    if (!token) {
      console.log(`qa-feedback: no token, would open an issue for ${record.docId}`);
      continue;
    }
    const created = await createIssue(issueFor(record));
    status.items[record.docId] = {
      kind: 'bug',
      itemId: record.itemId,
      outcome: 'raised',
      issue: created.number,
      at: record.createdAt || record.createTime || new Date().toISOString(),
    };
    console.log(`qa-feedback: ${record.docId} -> issue #${created.number}`);
  }

  for (const record of plan.votes) {
    const result = applyVote(decisions, record);
    decisions = result.decisions;
    if (result.applied) decisionsChanged = true;
    status.items[record.docId] = {
      kind: 'vote',
      vote: record.vote,
      itemId: record.itemId,
      outcome: result.applied ? 'applied' : 'unmatched',
      at: record.createdAt || record.createTime || new Date().toISOString(),
    };
    console.log(`qa-feedback: ${record.docId} -> vote ${record.vote} on ${record.itemId} ${result.applied ? 'applied' : 'UNMATCHED'}`);
  }

  status.generatedAt = new Date().toISOString();
  await writeFile(statusPath, `${JSON.stringify(status, null, 2)}\n`);
  if (decisionsChanged) await writeFile(decisionsPath, `${JSON.stringify(decisions, null, 2)}\n`);

  console.log(`qa-feedback: ${records.length} read, ${plan.bugs.length} bugs, ${plan.votes.length} votes, ${plan.skipped} already handled`);
}

const isMain = process.argv[1] && resolve(process.argv[1]).toLowerCase() === resolve(fileURLToPath(import.meta.url)).toLowerCase();
if (isMain) {
  await main();
}
