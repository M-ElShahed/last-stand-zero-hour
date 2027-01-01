import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { readSource } from './lib-repo-source.mjs';

/** Crownfall once fired Last Stand's assault-rifle sample for every arrow. It has its own sounds now. */
const src = (await readSource('src/games/crownfall/sounds.ts')).replace(/import \{ hubAudio \}.*\n/, 'const hubAudio = {};\n');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { renderSfx, renderMusic, CF_SFX_IDS, CF_SFX_RATE } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

const energy = (x, from = 0, to = x.length) => {
  let e = 0;
  for (let i = from; i < to; i++) e += x[i] * x[i];
  return e;
};

test('every sound is audible, never clips and ends without a click', () => {
  for (const id of CF_SFX_IDS) {
    const x = renderSfx(id);
    assert.ok(x.every(Number.isFinite), id);
    const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    assert.ok(peak > 0.85 && peak <= 0.91, `${id} peaks at ${peak}`);
    assert.ok(Math.abs(x[x.length - 1]) < 0.01, `${id} ends at ${x[x.length - 1]}`);
  }
});

test('the bow does not sound like a gun: no low punch, and the arrow is heard after the string', () => {
  const x = renderSfx('cf_bow');
  let low = 0;
  const bass = x.map((v) => (low += (v - low) * ((2 * Math.PI * 110) / CF_SFX_RATE)));
  assert.ok(energy(bass) / energy(x) < 0.15, `bass share ${energy(bass) / energy(x)}`);
  const at = (s) => Math.floor(s * CF_SFX_RATE);
  assert.ok(energy(x, at(0.05), at(0.2)) > energy(x) * 0.25, 'the whoosh carries on after the release');
});

test('the music loop has no seam', () => {
  const m = renderMusic();
  assert.ok(m.every(Number.isFinite));
  let step = 0;
  for (let i = 1; i < m.length; i++) step = Math.max(step, Math.abs(m[i] - m[i - 1]));
  assert.ok(Math.abs(m[0] - m[m.length - 1]) <= step, 'the wrap is no bigger than a step inside the loop');
});

test('Crownfall plays none of Last Stand\'s guns, explosions or street', async () => {
  const engine = await readSource('src/games/crownfall/CrownfallEngine.ts');
  assert.doesNotMatch(engine, /sound\.(playShot|playExplosion|playHit|playGateBuff|playUltimate)\(/);
  for (const [, mode, bed] of engine.matchAll(/sound\.setMusicMode\('(\w+)'(, CF_MUSIC_ID)?\)/g)) assert.ok(mode === 'none' || bed, `${mode} uses Crownfall's music`);
});
