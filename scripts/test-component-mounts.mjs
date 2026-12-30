import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join as joinPath } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { discoverGameScreens, readSourceFile } from './lib-screen-discovery.mjs';

/**
 * Two narrow guarantees about the game screens, and nothing wider.
 *
 * What this asserts: in every file under `src/games/` whose name ends in `Game.tsx`, a component that
 * is imported from a `.tsx` module is rendered in that file, and no rendered element sits behind a
 * literal `false` - written in place, or in a `const` the file can resolve to a literal.
 *
 * What this does NOT assert, and what an earlier version of this header overclaimed:
 * - that no feature can be unreachable. A component can be mounted inside `if (!flag) return null`,
 *   behind a runtime flag that is never true, or imported lazily through `React.lazy`, and none of
 *   that is visible here;
 * - that a component which is rendered actually works. It is a call-site check, not a behaviour
 *   check - `#108` needed a fake light for that, and `#109` needed a recording canvas.
 *
 * A narrow guard that says what it is stays alive. A guard that claims to be general gets deleted the
 * first time it is wrong about something outside its reach.
 *
 * The specific hole it was built for is real: `PerkDrop` was written, rendered in a test with
 * `react-dom/server`, and could still be switched off at its call site with `{false && <PerkDrop />}`
 * while every assertion passed. The same shape had already cost this project a dead perk system, a
 * purchase path nobody could reach, a guest save, a damage element and a late warm-up.
 */


// Discovered, not listed. The first version of this file hardcoded the two screens, so a new
// `ProbeGame.tsx` with an unmounted import left the suite green - the list rots in silence, which is
// the failure this check exists to catch. The two known screens are now only a floor the discovery has
// to clear, never the thing the check iterates.
const GAMES_DIR = fileURLToPath(new URL('../src/games', import.meta.url));
const GAME_SCREENS = (await discoverGameScreens(GAMES_DIR)).map((rel) => `src/games/${rel}`);

async function fileExists(path) {
  try {
    await readFile(path);
    return true;
  } catch {
    return false;
  }
}

async function readSource(relPath) {
  // A Windows checkout has CRLF and a Windows path has backslashes; nothing here should care. The path
  // is resolved to a real one rather than handing a file URL to readFile, which is what the harness
  // lint rejects.
  return (await readFile(fileURLToPath(new URL(`../${relPath}`, import.meta.url)), 'utf8')).replace(/\r\n/g, '\n');
}

function parse(source, relPath) {
  return ts.createSourceFile(relPath, source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
}

/** Every JSX element name used in the file. */
function renderedComponents(sourceFile) {
  const used = new Set();
  const visit = (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName;
      if (ts.isIdentifier(tag)) used.add(tag.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return used;
}

/**
 * Local imports that resolve to a `.tsx` file, which is what a component is here. Filtering by
 * capitalisation alone catches constants, types and engine classes - `HEROES`, `GameEngine` - and a
 * check that cries about those is a check somebody deletes.
 */
function importedComponents(sourceFile, screenPath) {
  const imported = [];
  const visit = (node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const spec = node.moduleSpecifier.text;
      if (!spec.startsWith('.')) return;
      const clause = node.importClause;
      if (!clause || !clause.namedBindings || !ts.isNamedImports(clause.namedBindings)) return;
      const base = new URL(`../${screenPath}`, import.meta.url);
      const resolved = new URL(spec, base);
      const candidate = `${fileURLToPath(resolved)}.tsx`;
      for (const element of clause.namedBindings.elements) {
        const name = element.name.text;
        if (element.isTypeOnly) continue;
        imported.push({ name, spec, tsxPath: candidate });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return imported;
}

/** True when the node is the left side of `false &&` or a ternary that can never pick it. */
function isBehindLiteralFalse(node, constFalses = new Set()) {
  let current = node;
  while (current.parent) {
    const parent = current.parent;
    if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
      // `{cond && <Comp />}`: the element is the right operand and the condition is on the left.
      if (parent.right === current && isLiteralFalseOrConst(parent.left, constFalses)) return true;
    }
    if (ts.isConditionalExpression(parent)) {
      if (parent.whenTrue === current && isLiteralFalseOrConst(parent.condition, constFalses)) return true;
      if (parent.whenFalse === current && isLiteralTrue(parent.condition)) return true;
    }
    current = parent;
  }
  return false;
}

/** Names used anywhere that is not a JSX tag: an argument, an initializer, a conditional branch. */
function identifiersUsedAsValue(sourceFile) {
  const used = new Set();
  const visit = (node) => {
    if (ts.isIdentifier(node)) {
      const parent = node.parent;
      const isTag =
        parent &&
        (ts.isJsxOpeningElement(parent) || ts.isJsxSelfClosingElement(parent) || ts.isJsxClosingElement(parent)) &&
        parent.tagName === node;
      const isDeclarationName =
        parent &&
        (ts.isImportSpecifier(parent) ||
          ts.isImportClause(parent) ||
          ts.isVariableDeclaration(parent) ||
          ts.isParameter(parent));
      if (!isTag && !isDeclarationName) used.add(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return used;
}

/** `const ENABLED = false;` - the file can resolve that name, so `{ENABLED && <X/>}` is dead too. */
function constLiteralFalses(sourceFile) {
  const names = new Set();
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      if (isLiteralFalse(node.initializer)) names.add(node.name.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return names;
}

function isLiteralFalse(node) {
  if (!node) return false;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return true;
  if (ts.isNumericLiteral(node) && node.text === '0') return true;
  if (node.kind === ts.SyntaxKind.NullKeyword) return true;
  if (ts.isParenthesizedExpression(node)) return isLiteralFalse(node.expression);
  return false;
}

function isLiteralFalseOrConst(node, constFalses) {
  if (isLiteralFalse(node)) return true;
  return Boolean(node && ts.isIdentifier(node) && constFalses.has(node.text));
}

function isLiteralTrue(node) {
  if (!node) return false;
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (ts.isParenthesizedExpression(node)) return isLiteralTrue(node.expression);
  return false;
}

/** The JSX elements in the file that are gated by something that is never true. */
function deadElements(sourceFile) {
  const dead = [];
  const constFalses = constLiteralFalses(sourceFile);
  const visit = (node) => {
    if ((ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) && isBehindLiteralFalse(node, constFalses)) {
      const name = ts.isJsxElement(node) ? node.openingElement.tagName : node.tagName;
      if (ts.isIdentifier(name)) dead.push(name.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return dead;
}

for (const screen of GAME_SCREENS) {
  // The title says exactly what is checked, and no more: a *named import* from a *.tsx module* has to
  // appear as a rendered element. It is not "no feature can be unreachable" - a component mounted
  // behind a runtime flag, or reached through React.lazy, is outside this and the header says so.
  test(`${screen}: every named import from a .tsx module is rendered`, async () => {
    const sourceFile = parse(await readSource(screen), screen);
    const rendered = renderedComponents(sourceFile);
    const isComponent = await Promise.all(
      importedComponents(sourceFile, screen).map((entry) => fileExists(entry.tsxPath))
    );
    const asValue = identifiersUsedAsValue(sourceFile);
    const missing = importedComponents(sourceFile, screen)
      // A component held in a variable and rendered through it - `const C = cond ? A : B; <C />` -
      // is rendered. Reporting it would send the author to delete an import that is in use, and the
      // first time that happens the whole check gets deleted instead.
      .filter((entry, index) => isComponent[index] && !rendered.has(entry.name) && !asValue.has(entry.name))
      .map(({ name, spec }) => `${name} (from ${spec})`);
    assert.deepEqual(
      missing,
      [],
      `imported but never rendered in ${screen}: ${missing.join(', ')} - a named import from a .tsx module that never appears as an element is a component nobody can reach`
    );
  });

  test(`${screen}: nothing is rendered behind a literal false`, async () => {
    const sourceFile = parse(await readSource(screen), screen);
    assert.deepEqual(
      deadElements(sourceFile),
      [],
      'a literal false in front of a component is how a working feature gets switched off without deleting it'
    );
  });
}

test('the perk drop is mounted in Last Stand, as an element with its props', async () => {
  // The specific case behind the general check: #106 shipped a component whose render test passed
  // while its call site could be disabled in one character.
  const source = await readSource('src/games/last-stand/LastStandGame.tsx');
  const sourceFile = parse(source, 'LastStandGame.tsx');
  let found = null;
  const visit = (node) => {
    if (ts.isJsxSelfClosingElement(node) && ts.isIdentifier(node.tagName) && node.tagName.text === 'PerkDrop') {
      found = node;
    }
    if (ts.isJsxElement(node)) {
      const name = node.openingElement.tagName;
      if (ts.isIdentifier(name) && name.text === 'PerkDrop') found = node.openingElement;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  assert.ok(found, '<PerkDrop /> must be rendered in the combat HUD');
  const props = found.attributes.properties
    .filter((attr) => ts.isJsxAttribute(attr))
    .map((attr) => attr.name.getText());
  for (const prop of ['ready', 'runEnded', 'engine']) {
    assert.ok(props.includes(prop), `<PerkDrop /> must receive ${prop}: ${props.join(', ')}`);
  }
  assert.ok(props.includes('isAr'), 'and the language');
});

test('the check fails on the shapes it exists to catch', () => {
  // Proving the detector on fixtures, so a green run means something: each of these is the edit a
  // person makes when disabling a feature "for now".
  const cases = [
    ['false && element', 'const A = () => <div>{false && <PerkDrop />}</div>;'],
    ['zero && element', 'const A = () => <div>{0 && <PerkDrop />}</div>;'],
    ['null && element', 'const A = () => <div>{null && <PerkDrop />}</div>;'],
    ['ternary with literal-false condition', 'const A = () => <div>{false ? <PerkDrop /> : null}</div>;'],
    ['ternary with literal-true alternate', 'const A = () => <div>{true ? null : <PerkDrop />}</div>;'],
  ];
  for (const [name, code] of cases) {
    const sourceFile = parse(code, 'fixture.tsx');
    assert.deepEqual(deadElements(sourceFile), ['PerkDrop'], `${name} must be caught`);
  }
  // And it must not fire on a real condition, or it would be turned off within a day.
  const live = parse('const A = ({ ready }) => <div>{ready && <PerkDrop />}</div>;', 'fixture.tsx');
  assert.deepEqual(deadElements(live), [], 'a runtime condition is not a disabled feature');
});

test('an imported component that is never rendered is caught', () => {
  const sourceFile = parse(
    `import { PerkDrop } from './PerkDrop';\nexport const A = () => <div>nothing</div>;`,
    'fixture.tsx'
  );
  const rendered = renderedComponents(sourceFile);
  const missing = importedComponents(sourceFile, 'fixture.tsx').filter(({ name }) => !rendered.has(name));
  assert.deepEqual(missing.map((m) => m.name), ['PerkDrop']);
});

test('a component held in a variable is rendered, not dead', () => {
  // Zaki's false positive: `const C = cond ? A : B; <C />` was reported as "imported and not
  // mounted", with advice to delete the import. The component is rendered, through a variable, and
  // the first author who is told to delete a working import deletes the check instead.
  const source = `
    import { PerkDrop } from './PerkDrop';
    import { LeaderboardModal } from './LeaderboardModal';
    const C = cond ? PerkDrop : LeaderboardModal;
    export const A = () => <C />;
  `;
  const sourceFile = parse(source, 'fixture.tsx');
  const rendered = renderedComponents(sourceFile);
  const asValue = identifiersUsedAsValue(sourceFile);
  const missing = importedComponents(sourceFile, 'fixture.tsx')
    .filter(({ name }) => !rendered.has(name) && !asValue.has(name));
  assert.deepEqual(missing.map((m) => m.name), [], 'a component rendered through a variable is used');
});

test('a const that holds a literal false is a disabled element too', () => {
  // `const ENABLED = false; {ENABLED && <X />}` walked past the first version, because the analysis
  // resolved literals and not names. One line to close, and it is how the edit is usually written.
  const source = `
    const ENABLED = false;
    export const A = () => <div>{ENABLED && <PerkDrop />}</div>;
  `;
  assert.deepEqual(deadElements(parse(source, 'fixture.tsx')), ['PerkDrop']);
  const live = `
    const ENABLED = true;
    export const A = () => <div>{ENABLED && <PerkDrop />}</div>;
  `;
  assert.deepEqual(deadElements(parse(live, 'fixture.tsx')), [], 'a true const is not a disabled element');
});

test('a new game screen is discovered without editing a list', async () => {
  // Zaki added src/games/probe/ProbeGame.tsx with an unmounted import and the suite stayed 7/7,
  // because the screens were two hardcoded paths. A list that has to be maintained rots in silence.
  const root = await mkdtemp(joinPath(tmpdir(), 'screens-'));
  await mkdir(joinPath(root, 'probe'), { recursive: true });
  await mkdir(joinPath(root, 'last-stand'), { recursive: true });
  await writeFile(joinPath(root, 'probe', 'ProbeGame.tsx'), 'export const A = () => null;\n');
  await writeFile(joinPath(root, 'last-stand', 'LastStandGame.tsx'), 'export const B = () => null;\n');
  await writeFile(joinPath(root, 'probe', 'ProbeEngine.ts'), 'export const C = 1;\n');
  const found = await discoverGameScreens(root);
  assert.deepEqual(found, ['last-stand/LastStandGame.tsx', 'probe/ProbeGame.tsx']);
});

test('every discovered screen is actually checked', () => {
  assert.ok(GAME_SCREENS.length >= 2, `discovery found ${GAME_SCREENS.length} screens`);
  assert.ok(
    GAME_SCREENS.some((screen) => screen.endsWith('LastStandGame.tsx')),
    'the real screens are in the discovered set'
  );
});
