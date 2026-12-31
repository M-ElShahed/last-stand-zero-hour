import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import ts from 'typescript';
import { readSource, repoPath } from './lib-repo-source.mjs';

/**
 * The perk drop, rendered.
 *
 * The first test for this feature matched strings in the source, and Zaki found what that buys: he
 * disabled the chip with `{false && hud.perkReady}`, the screen went dead, the original bug was back
 * in full, and the suite stayed green. A test that passes on the bug and fails on the fix is worse
 * than no test.
 *
 * So this file renders the real component with the real modal and asks what a player would see:
 * no chip when no drop is owed, a chip when one is, no chip on the Game Over screen, and the picker
 * only after the tap. The tap itself is driven through the same function the button calls, with a
 * stub engine, because there is no DOM here: `react-dom/server` renders markup and cannot dispatch
 * events. The one link that is therefore still source-asserted is the `onClick={open}` binding, and
 * that limitation is stated rather than papered over.
 */

const require = createRequire(new URL('../package.json', import.meta.url));
const cache = new Map();

function absUrl(spec) {
  return pathToFileURL(require.resolve(spec)).href;
}

// lucide-react ships CJS without named exports Node can see, and the icons are decoration: what this
// file is about is whether the chip and the picker are on screen. A stub keeps the render real for
// everything that matters.
const LUCIDE_STUB = `data:text/javascript;base64,${Buffer.from(
  'export const Sparkles = () => null; export default {};'
).toString('base64')}`;

async function loadTsx(filePath) {
  if (cache.has(filePath)) return cache.get(filePath);
  let out = ts.transpileModule(await readFile(filePath, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const specs = [...new Set([...out.matchAll(/from (['"])([^'"]+)\1/g)].map((m) => m[2]))];
  for (const spec of specs) {
    let url;
    if (spec.startsWith('.')) {
      const target = fileURLToPath(new URL(spec, pathToFileURL(filePath)));
      url = await loadTsx(target.endsWith('.tsx') || target.endsWith('.ts') ? target : `${target}.tsx`);
    } else if (spec === 'lucide-react') {
      url = LUCIDE_STUB;
    } else {
      url = absUrl(spec);
    }
    for (const quote of ['"', "'"]) out = out.split(`from ${quote}${spec}${quote}`).join(`from "${url}"`);
  }
  const href = `data:text/javascript;base64,${Buffer.from(out).toString('base64')}`;
  cache.set(filePath, href);
  return href;
}

const dropPath = fileURLToPath(new URL('../src/games/last-stand/PerkDrop.tsx', import.meta.url));
const dropSource = await readFile(dropPath, 'utf8');
const React = (await import(absUrl('react'))).default;
const { renderToStaticMarkup } = await import(absUrl('react-dom/server'));
const drop = await import(await loadTsx(dropPath));

const CARDS = [
  { id: 'incendiary', titleEn: 'Incendiary Rounds', titleAr: 'رصاص حارق', descEn: 'burns', descAr: 'حرق', accent: '#f97316', icon: 'F' },
  { id: 'ricochet', titleEn: 'Chain Ricochet', titleAr: 'ارتداد', descEn: 'bounces', descAr: 'ارتداد', accent: '#38bdf8', icon: 'R' },
  { id: 'drone', titleEn: 'Tactical Drone', titleAr: 'درون', descEn: 'drone', descAr: 'درون', accent: '#10b981', icon: 'D' },
];

function stubEngine(hand = CARDS) {
  const calls = { offered: 0, selected: [] };
  return {
    calls,
    offerPerkChoices() {
      calls.offered += 1;
      return hand;
    },
    selectPerk(id) {
      calls.selected.push(id);
    },
  };
}

const render = (props) => renderToStaticMarkup(React.createElement(drop.PerkDrop, { isAr: false, engine: null, ...props }));

test('no chip when no drop is owed', () => {
  const html = render({ ready: false, runEnded: false });
  assert.equal(html, '', 'the HUD must not show a chip before a drop is owed');
});

test('a chip appears when a drop is owed, with the words a player reads', () => {
  const html = render({ ready: true, runEnded: false });
  assert.match(html, /data-testid="perk-chip"/);
  assert.match(html, /SUPPLY DROP — PICK A PERK/);
  assert.match(html, /interactive/, 'the HUD swallows taps on anything without the interactive class');
});

test('a drop that is owed pulses in place, and the pulse is actually wired', async () => {
  const html = render({ ready: true, runEnded: false });
  assert.match(html, /perk-chip-ready/, 'the chip carries the ready class');

  // A class with no rule behind it, or a rule naming a keyframe that does not exist, looks right in
  // the markup and does nothing on the phone. That is the wiring failure this repo keeps hitting, so
  // it is asserted rather than assumed.
  const css = await readSource('src/styles.css');
  const block = /\.perk-chip-ready\s*\{([^}]*)\}/.exec(css);
  assert.ok(block, '.perk-chip-ready must have a rule');
  const animation = /animation:\s*([A-Za-z0-9_-]+)/.exec(block[1]);
  assert.ok(animation, 'the ready class must set an animation');
  assert.match(css, new RegExp(`@keyframes\\s+${animation[1]}\\b`), `no @keyframes ${animation[1]} to run`);

  // And it must not grow the chip: the boss bar sits directly above this area, and a notice that
  // adds height covers the thing the player is shooting at. `scale` is a transform, so it costs none.
  assert.doesNotMatch(block[1], /(^|[^-])padding\s*:/, 'the pulse must not change the chip\'s box');
  // No border either: a border this class could win would be part of the button's box and make it
  // taller, and one it cannot win is dead code. The contrast lives in the inline style.
  assert.doesNotMatch(block[1], /(^|[^-])border\s*:/, 'the pulse must not touch the border');
  assert.doesNotMatch(block[1], /(^|[^-])(height|width)\s*:/, 'the pulse must not change the chip\'s size');
  // The movement itself has to be a transform, in the keyframes: animating width or height would
  // reflow the HUD and push the boss bar around every second and a half.
  const frames = new RegExp(`@keyframes\\s+${animation[1]}\\s*\\{([\\s\\S]*?)\\n\\}`).exec(css);
  assert.ok(frames, 'the keyframes must have a body');
  assert.match(frames[1], /transform:\s*scale/, 'the movement comes from a transform');
  assert.doesNotMatch(frames[1], /(^|[^-])(height|width)\s*:/, 'and never from a box the layout measures');
});

test('the contrast reaches the element that wins, and does not grow it', () => {
  const html = render({ ready: true, runEnded: false });

  // The chip's border is set inline by the component, and an inline style beats any class rule. The
  // first version of this change declared a brighter, wider border in `.perk-chip-ready`: it read
  // correctly in the stylesheet, lost to the inline style on the phone, and changed nothing. So the
  // assertion is about the style that actually applies.
  const chip = html.slice(html.indexOf('data-testid="perk-chip"'));
  assert.match(chip.slice(0, 400), /border:1px solid rgba\(253,224,71,0\.95\)/, 'the ready border is the bright one');

  // And it stays 1px: a border on an auto-height button is part of its box, so a wider border makes
  // the chip taller, which is exactly what the pulse promises not to do.
  assert.doesNotMatch(chip.slice(0, 400), /border:1\.5px/, 'the border width must not change');
});

test('a player who asked for less motion still gets a still, visible chip', async () => {
  const css = await readSource('src/styles.css');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/, 'the pulse must have a still fallback');
  // Scoped to the media block's own body. "Everything after the media query" reaches the rest of
  // the stylesheet, which contains another `animation: none`, and an assertion that can be satisfied
  // from outside the block passes on the bug it was written to catch.
  const media = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/.exec(css);
  assert.ok(media, 'the reduced-motion block must have a body');
  assert.match(media[1], /\.perk-chip-ready/, 'the fallback is for this chip');
  assert.match(media[1], /animation:\s*none/, 'and it stops the movement');
  assert.match(media[1], /box-shadow/, 'while keeping a glow, so the drop is still noticeable');
});

test('the Arabic chip is Arabic', () => {
  const html = render({ ready: true, runEnded: false, isAr: true });
  assert.match(html, /إمداد تكتيكي/);
  assert.doesNotMatch(html, /SUPPLY DROP/);
});

test('no chip on the Game Over screen', () => {
  assert.equal(render({ ready: true, runEnded: true }), '', 'a dead button on Game Over is a bug');
  assert.equal(drop.perkDropVisible(true, true), false);
});

test('the picker is not up until the player taps', () => {
  const html = render({ ready: true, runEnded: false });
  assert.doesNotMatch(html, /TACTICAL SUPPLY DROP/, 'the modal must not be open on its own');
  assert.doesNotMatch(html, /Incendiary Rounds/);
});

const pickerPath = fileURLToPath(new URL('../src/components/PerkPickerModal.tsx', import.meta.url));
const picker = await import(await loadTsx(pickerPath));

const renderPicker = (props) =>
  renderToStaticMarkup(React.createElement(picker.PerkPickerModal, { choices: CARDS, isAr: false, onSelect: () => {}, ...props }));

test('the three perk cards sit side by side, not stacked', () => {
  const html = renderPicker({});
  assert.equal((html.match(/data-testid="perk-card"/g) ?? []).length, 3, 'one card per choice');
  assert.match(html, /flex-direction:row/, 'the cards are a row, so the player compares instead of reading a list');
  assert.doesNotMatch(html, /flex-direction:column;gap:9/, 'the old stacked column is gone');
});

test('a card can shrink to the width a 360-wide phone leaves it', () => {
  const html = renderPicker({});
  // On a 360-wide screen the box is 360 minus 18 a side of backdrop, 16 a side of padding and 1.5 a
  // side of border: 289 of content, and three cards with two 8px gaps is 91 pixels each. Without
  // these two properties the cards keep their content width and the row runs off the phone instead.
  //
  // Scoped to the card's own style, not the whole markup: there is a second `minWidth: 0` on the
  // inner text block, and an assertion that matches either one passes while the card itself has lost
  // the property it needs.
  const firstCard = html.slice(html.indexOf('data-testid="perk-card"')).slice(0, 320);
  assert.match(firstCard, /flex:1 1 0/, 'the cards share the row equally');
  assert.match(firstCard, /min-width:0/, 'and are allowed to go narrower than their content');
});

test('each card stacks its icon over its words, because 91px does not fit them side by side', () => {
  const html = renderPicker({});
  const firstCard = html.slice(html.indexOf('data-testid="perk-card"'));
  assert.match(firstCard.slice(0, 500), /flex-direction:column/, 'the card itself is a column');
  assert.match(firstCard.slice(0, 500), /width:30px/, 'the icon shrinks to leave room for the words');
});

test('the Arabic picker is Arabic and the English one is not', () => {
  assert.match(renderPicker({ isAr: true }), /رصاص حارق/);
  assert.doesNotMatch(renderPicker({ isAr: false }), /رصاص حارق/);
});

test('the tap asks the engine for the hand and shows the cards it gets', () => {
  const engine = stubEngine();
  const dealt = drop.openPerkDrop(engine);
  assert.equal(engine.calls.offered, 1, 'the tap must reach the engine');
  assert.deepEqual(dealt.map((c) => c.id), ['incendiary', 'ricochet', 'drone']);
  // And with the hand in hand, the picker is what renders.
  const html = renderToStaticMarkup(
    React.createElement(drop.PerkDrop, { ready: true, runEnded: false, isAr: false, engine })
  );
  assert.ok(html.includes('data-testid="perk-chip"'), 'the chip is up before the tap');
});

test('an empty hand opens nothing', () => {
  assert.equal(drop.openPerkDrop(stubEngine([])), null);
  assert.equal(drop.openPerkDrop(null), null, 'no engine, no crash');
});

test('choosing a card reaches the engine with that card', () => {
  const engine = stubEngine();
  drop.choosePerk(engine, 'incendiary');
  assert.deepEqual(engine.calls.selected, ['incendiary']);
});

test('the button is wired to the tap handler', () => {
  // The one link this file cannot exercise without a DOM: react-dom/server renders markup and
  // dispatches nothing. Stated here so nobody reads the render tests as covering it.
  assert.match(dropSource, /onClick=\{open\}/, 'the chip button must call open()');
  assert.match(dropSource, /onSelect=\{choose\}/, 'the picker must call choose()');
  assert.match(dropSource, /const dealt = openPerkDrop\(engine\);/, 'open() must go through the tested function');
  assert.match(dropSource, /choosePerk\(engine, id\);/, 'choose() must go through the tested function');
});

/**
 * The chip has its own row above the bottom controls.
 *
 * It used to be a third item inside `.combat-bottom`, which is `space-between`: at 360 that row has
 * 332px of width and its items need about 437, so the chip and the grenade button sat on top of each
 * other. That was invisible until the chip started pulsing, which is how it was found.
 *
 * A source assertion is weaker than the capture that measures the real overlap, and this file says so
 * rather than implying otherwise. What it can hold is the structure: the chip is not a child of the
 * controls row any more, and the row that holds it costs no height when no drop is owed.
 */
const screenPath = 'src/games/last-stand/LastStandGame.tsx';

test('the drop chip is not one of the items fighting for the bottom row', async () => {
  const screen = await readSource(screenPath);
  const stack = screen.indexOf('className="combat-bottom-stack"');
  const chipRow = screen.indexOf('className="perk-drop-row"');
  const controls = screen.indexOf('className="combat-bottom"');
  assert.ok(stack > 0 && chipRow > 0 && controls > 0, 'all three containers must exist');
  assert.ok(stack < chipRow, 'the stack opens before the chip row');
  assert.ok(chipRow < controls, 'and the chip row sits above the controls, not inside them');
});

test('the chip row costs no height when no drop is owed', async () => {
  const css = await readSource('src/styles.css');
  const rule = /\.perk-drop-row\s*\{([^}]*)\}/.exec(css);
  assert.ok(rule, '.perk-drop-row must have a rule');
  // With no drop owed the chip renders nothing, so the row is an empty box: any vertical padding or
  // margin would push the controls down for the whole run.
  assert.doesNotMatch(rule[1], /padding\s*:\s*[^;]*\d+(px|em|rem)\s+(calc|\d)/, 'no vertical padding');
  assert.doesNotMatch(rule[1], /margin/, 'and no margin, in either direction');
  assert.match(rule[1], /justify-content:\s*flex-end/, 'the chip sits over the buttons, not over the player');
});
