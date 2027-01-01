import test from 'node:test';
import assert from 'node:assert/strict';
import { readSource } from './lib-repo-source.mjs';

const screen = await readSource('src/games/last-stand/LastStandGame.tsx');
const css = await readSource('src/styles.css');

test('the four mode buttons live in one row of their own', () => {
  const row = screen.slice(screen.indexOf('<div className="mode-row">'));
  const block = row.slice(0, row.indexOf('</div>\n                  </div>'));
  const toggles = block.match(/className=\{`hc-toggle/g) ?? [];
  assert.equal(toggles.length, 4, `all four mode buttons have to be inside .mode-row, found ${toggles.length}`);
  assert.ok(!/mode-row/.test(screen.slice(screen.indexOf('</div>\n                  </div>'), screen.indexOf('</div>\n                  </div>') + 400)), 'and the row closes after the last one');
});

test('the row is four columns that share the width, not a wrapping flex line', () => {
  const rule = css.slice(css.indexOf('.mode-row {'), css.indexOf('.mode-row {') + 400);
  assert.match(rule, /grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/, 'four equal columns');
  assert.match(rule, /display: grid/);
  assert.ok(!/flex-wrap/.test(rule), 'a wrapping row is the bug, not the fix');
  assert.match(css, /\.mode-row \.hc-toggle \{[^}]*min-width: 0;/, 'a column cannot shrink below its content without this');
});

test('360 gets a tighter row rather than a second line', () => {
  const narrow = css.slice(css.indexOf('@media (max-width: 360px)'));
  const block = narrow.slice(0, narrow.indexOf('}') + 200);
  assert.match(block, /\.mode-row \{ gap: 4px; \}/, 'the gap closes first');
  assert.match(block, /font-size: 10\.5px/, 'then the label shrinks');
  assert.ok(!/grid-template-columns: repeat\([23]/.test(block), 'it stays four columns at 360');
});
