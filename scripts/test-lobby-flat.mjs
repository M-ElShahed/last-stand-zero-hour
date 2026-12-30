import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');

const rule = (selector) => {
  const start = css.indexOf(selector + ' {');
  assert.ok(start > -1, `${selector} must exist`);
  const end = css.indexOf('}', start);
  return css.slice(start, end);
};

const LOBBY_SURFACES = ['.top-bar', '.pill', '.icon-btn', '.auth-btn', '.hero-nameplate-main', '.lobby-dock', '.bottom-nav'];

const lum = (hex) => {
  const c = hex.replace('#', '').match(/../g).map((h) => parseInt(h, 16) / 255);
  const lin = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
};
const contrast = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('no lobby HUD surface blurs what is behind it', () => {
  for (const sel of LOBBY_SURFACES) {
    assert.doesNotMatch(rule(sel), /backdrop-filter|-webkit-backdrop-filter/, `${sel} must not blur`);
  }
});

test('every lobby surface is a flat, opaque panel: solid fill, 8px radius, 1px border', () => {
  for (const sel of LOBBY_SURFACES) {
    const body = rule(sel);
    if (/background:/.test(body)) {
      assert.doesNotMatch(body, /linear-gradient|radial-gradient/, `${sel} must not paint a gradient`);
      const fill = body.match(/background:\s*(#[0-9a-fA-F]{6})\s*;/);
      assert.ok(fill, `${sel} must paint an opaque hex fill, not a translucent one`);
    }
    const radius = body.match(/border-radius:\s*(\d+)px/);
    if (radius) assert.equal(radius[1], '8', `${sel} must use the flat 8px radius`);
    for (const m of body.matchAll(/border(?:-top|-bottom|-left|-right)?:\s*([\d.]+)px/g)) {
      assert.equal(m[1], '1', `${sel} border must be a 1px hairline, got ${m[1]}px`);
    }
  }
});

test('text on the flattened dock fill still clears WCAG AA', () => {
  const fill = rule('.lobby-dock').match(/background:\s*(#[0-9a-fA-F]{6})/)[1];
  for (const text of ['#ffffff', '#e0f2fe', '#bae6fd']) {
    const ratio = contrast(fill, text);
    assert.ok(ratio >= 4.5, `${text} on ${fill} is ${ratio.toFixed(2)}:1, below AA 4.5`);
  }
});

const lobbyMarkup = await readFile(new URL('../src/games/last-stand/LastStandGame.tsx', import.meta.url), 'utf8');
const EMOJI = /[\u{1F000}-\u{1FAFF}\u2600-\u27BF\u{2B00}-\u{2BFF}]/u;

test('the lobby dock draws icons, not emoji', () => {
  const chip = lobbyMarkup.match(/<span className="chip active chapter-chip">[\s\S]{0,220}?<\/span>\s*<\/span>/);
  assert.ok(chip, 'the chapter chip must still be there');
  assert.doesNotMatch(chip[0], EMOJI, 'an emoji renders in the OS palette, not the panel palette');
  assert.match(chip[0], /<Globe size=\{12\} \/>/, 'the chapter chip must use the monochrome globe');

  const bossMark = lobbyMarkup.match(/<span className="city-node-boss">[\s\S]{0,80}?<\/span>/);
  assert.ok(bossMark, 'the boss marker must still be there');
  assert.doesNotMatch(bossMark[0], EMOJI, 'the boss marker must be an SVG skull, not an emoji one');
  assert.match(bossMark[0], /<Skull size=\{9\} \/>/);

  const mapTitle = lobbyMarkup.match(/<div className="map-screen-title">[\s\S]{0,240}?<\/div>/);
  assert.ok(mapTitle, 'the map title must still be there');
  assert.doesNotMatch(mapTitle[0], EMOJI, 'the map title must not carry an emoji globe');
  assert.match(mapTitle[0], /<Globe size=\{14\} \/>/);
});

test('the active chapter chip clears AA on its own fill, not on the dock behind it', () => {
  const active = rule('.chip.active');
  assert.doesNotMatch(active, /linear-gradient/, 'a gradient means the label sits on a moving fill');
  const fill = active.match(/background:\s*(#[0-9a-fA-F]{6})/)[1];
  const ratio = contrast(fill, '#ffffff');
  assert.ok(ratio >= 4.5, `white on ${fill} is ${ratio.toFixed(2)}:1, under the AA floor`);
  const chip = rule('.chip');
  const chipFill = chip.match(/background:\s*(#[0-9a-fA-F]{6})/);
  assert.ok(chipFill, 'the resting chip must be an opaque fill too');
  assert.ok(contrast(chipFill[1], '#e0f2fe') >= 4.5, 'resting chip label must clear AA');
});

test('the gold readout cannot be cut, whatever the language or the number', () => {
  const gold = rule('.pill-gold');
  assert.match(gold, /flex: 0 0 auto/, 'the gold pill must refuse to shrink');
  assert.match(gold, /white-space: nowrap/, 'a wrapped gold number is a clipped gold number');
  assert.match(gold, /font-variant-numeric: tabular-nums/, 'a proportional figure jitters as it counts');

  const auth = rule('.auth-btn');
  assert.match(auth, /min-width: 0/, 'the account button is what gives way, so it must be allowed to');
  assert.match(auth, /text-overflow: ellipsis/);
  assert.match(css, /\.top-bar > div \{\s*min-width: 0;/, 'both top-bar groups must be allowed to shrink');

  // Width budget at 360 with a six digit count: the pill's own content plus the back button, a
  // usable account button and the bar's padding has to fit inside the screen. Digit advance is
  // estimated at 0.62em for a bold sans, which is generous rather than optimistic.
  const digits = '99,999'.length;
  const pill = 12 * 2 + 13 + 6 + digits * 14 * 0.62; // padding + icon + gap + figures
  const row = 12 * 2 + 36 + 6 + pill + 8 + 64; // bar padding + back button + gaps + auth button floor
  assert.ok(row <= 360, `the top bar needs ${row.toFixed(0)}px at 360 with 99,999 gold`);
});
