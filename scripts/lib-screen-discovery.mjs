import { readFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

/**
 * Which files are game screens.
 *
 * The first version of the mount check hardcoded two paths, so a new `ProbeGame.tsx` could be added
 * with an unmounted import and the suite stayed green - the list would rot in silence, which is the
 * same failure as everything else it was written to catch. A file under `src/games/` whose name ends
 * in `Game.tsx` is a screen; that rule is the discovery, and the test proves a new file is picked up
 * without anybody editing a list.
 */
export const SCREEN_PATTERN = /Game\.tsx$/;

export async function discoverGameScreens(rootDir) {
  const found = [];
  async function walk(dir) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (SCREEN_PATTERN.test(entry.name)) {
        // Forward slashes on every platform: a caller compares these against repo paths written with
        // '/', and on Windows `relative()` hands back backslashes, so the comparison silently fails.
        found.push(relative(rootDir, full).split(sep).join('/'));
      }
    }
  }
  await walk(rootDir);
  return found.sort();
}

/** Reads a file, normalised so a Windows checkout behaves the same. */
export async function readSourceFile(path) {
  return (await readFile(path, 'utf8')).replace(/\r\n/g, '\n');
}
