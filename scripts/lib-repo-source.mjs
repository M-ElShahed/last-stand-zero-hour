import { readFile } from 'node:fs/promises';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Reading a source file from a test, the one way that works on every machine.
 *
 * Three portability bugs landed in one day, each found by accident on somebody's laptop and each
 * costing a debugging session that had nothing to do with the code under test:
 *
 * 1. a regex with `\n` against a Windows checkout, where every line ends `\r\n`;
 * 2. `path.relative` returning backslashes, so a path assertion passed on macOS and failed on
 *    Windows;
 * 3. `new URL(...).pathname` fed to `readFile`, which on Windows yields `/C:/...` and on a path with
 *    a space yields `%20`.
 *
 * The class of bug is "the harness only works where it was written", so the fix is a helper rather
 * than three patches: every test reads source through here, and `test-harness-portability.mjs` fails
 * if one goes back to `readFile(new URL(...))` or `.pathname`.
 */

/** An absolute filesystem path for a repo-relative path or a file URL, with real separators. */
export function repoPath(target) {
  if (target instanceof URL) return fileURLToPath(target);
  if (typeof target === 'string' && target.startsWith('file:')) return fileURLToPath(target);
  // Accept repo-relative ('src/game/x.ts'), './'-prefixed and '../'-prefixed forms: the tests were
  // written against `new URL('../src/...', import.meta.url)` and moving them all to one style is a
  // separate cleanup, so the helper takes what they have.
  const clean = String(target).replace(/^(\.\.\/)+/, '').replace(/^\.\//, '');
  return fileURLToPath(new URL(`../${clean}`, import.meta.url));
}

/** Source text with line endings normalised, so a match written with `\n` holds on Windows too. */
export function normaliseNewlines(text) {
  return String(text).replace(/\r\n/g, '\n');
}

/** Read a repo-relative source file (or a file URL) as normalised text. */
export async function readSource(target) {
  return normaliseNewlines(await readFile(repoPath(target), 'utf8'));
}

/** Read any absolute path as normalised text. */
export async function readSourceAt(absolutePath) {
  return normaliseNewlines(await readFile(absolutePath, 'utf8'));
}

/** The repo root as an absolute path. */
export const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * A repo-relative path with forward slashes, for comparing against paths that come from discovery.
 * `path.relative` returns backslashes on Windows, which is the second bug this file exists for.
 */
export function repoRelative(absolutePath) {
  return relative(REPO_ROOT, absolutePath).split('\\').join('/');
}

/**
 * The code of a file, with comments and string contents blanked out.
 *
 * The portability lint matches source text, so without this a comment that *mentions* the pattern it
 * forbids counts as a violation - which means the only safe way to document the rule is to break it,
 * and people stop writing the comment rather than the code. Blanking comments and strings keeps the
 * offsets and the line breaks and leaves only what the parser would call code.
 */
export function codeOnly(source) {
  const text = String(source);
  const out = text.split('');
  let i = 0;
  const blank = (from, to) => {
    for (let j = from; j < to && j < out.length; j += 1) if (out[j] !== '\n') out[j] = ' ';
  };
  while (i < text.length) {
    const two = text.slice(i, i + 2);
    if (two === '//') {
      const end = text.indexOf('\n', i);
      const stop = end === -1 ? text.length : end;
      blank(i, stop);
      i = stop;
    } else if (two === '/*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end === -1 ? text.length : end + 2;
      blank(i, stop);
      i = stop;
    } else if (text[i] === "'" || text[i] === '"' || text[i] === '`') {
      const quote = text[i];
      let j = i + 1;
      while (j < text.length) {
        if (text[j] === '\\') { j += 2; continue; }
        if (text[j] === quote) break;
        j += 1;
      }
      blank(i + 1, j);
      i = j + 1;
    } else {
      i += 1;
    }
  }
  return out.join('');
}
