/**
 * Time to kill a boss, from the game's own numbers.
 *
 * The question this answers is the one `#80ب` turns on: at the moment a boss walks on, how long
 * does a player actually need to bring it down - and does that stay under a minute as the run goes
 * on. It reads the boss HP from `bossHp.ts` (the same function the engine uses), the weapon damage
 * from the real weapon table, and the boss phase floors from `bossPhases.ts`, so a change to any of
 * them moves this report instead of leaving a stale table behind.
 *
 * It does NOT model aiming, misses, reloads, ammo, or a boss that reaches the player. Those make
 * real fights longer than this number, which is why the threshold is a floor and not a promise:
 * the harness proves the *arithmetic* fits in the budget, and the playtest proves the fight does.
 *
 *   node scripts/ttk-sim.mjs            # print the table
 *   node scripts/ttk-sim.mjs --check    # fail if any boss needs more than the budget
 */
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const BUDGET_SEC = 60;

/**
 * Loads a TypeScript module and its relative imports into Node as data URLs.
 *
 * `data.ts` pulls in `cities.ts`, which pulls in the platform data, so a single-file transpile is
 * not enough. Each relative specifier is resolved, loaded the same way, and rewritten to the data
 * URL of the loaded module, which keeps one copy of every file in the graph.
 */
const loaded = new Map();

async function resolve(url) {
  for (const candidate of [url, new URL(`${url.href}.ts`), new URL(`${url.href}/index.ts`)]) {
    try {
      await readFile(candidate, 'utf8');
      return candidate;
    } catch {
      /* try the next shape */
    }
  }
  throw new Error(`cannot resolve ${url.href}`);
}

async function loadTs(rel, fromUrl = import.meta.url) {
  const url = await resolve(new URL(rel, fromUrl));
  const key = url.href;
  if (loaded.has(key)) return loaded.get(key);
  const src = await readFile(url, 'utf8');
  const specs = [...src.matchAll(/from\s+['"](\.[^'"]+)['"]/g)].map((m) => m[1]);
  const rewritten = new Map();
  for (const spec of new Set(specs)) {
    const dep = await loadTs(spec, url);
    rewritten.set(spec, dep.dataUrl);
  }
  let out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  for (const [spec, dataUrl] of rewritten) {
    out = out.split(`'${spec}'`).join(`'${dataUrl}'`).split(`"${spec}"`).join(`"${dataUrl}"`);
  }
  const dataUrl = `data:text/javascript;base64,${Buffer.from(out).toString('base64')}`;
  const entry = { mod: await import(dataUrl), dataUrl };
  loaded.set(key, entry);
  return entry;
}

const bossHp = (await loadTs('../src/game/engine/bossHp.ts')).mod;
const phases = (await loadTs('../src/game/bossPhases.ts')).mod;
const data = (await loadTs('../src/game/data.ts')).mod;
const clock = (await loadTs('../src/game/endlessClock.ts')).mod;

/** Sustained damage per second for one weapon, crits averaged in. No reload, no misses. */
export function weaponDps(w) {
  const crit = 1 + w.critChance * (w.critMult - 1);
  return w.baseDamage * w.pellets * w.fireRate * crit;
}

const RIFLE = data.WEAPONS.find((w) => w.id === 'ar_m4');
/** Solo rifle by default; `DPS=520` models a full squad with its gates up. */
const SOLO_DPS = Number(process.env.DPS ?? weaponDps(RIFLE));

/**
 * Bosses carry phase floors: a phase cannot be skipped before its smash cycle, so the effective
 * time is the phase floor plus the time the remaining HP takes. This walks the same helpers the
 * engine does, at the engine's own step, and returns the seconds to zero.
 */
function ttkWithPhases(maxHp, dps, kind = 'sector') {
  const dt = 0.05;
  let hp = maxHp;
  let phase = 1;
  let phaseElapsed = 0;
  let shielded = false;
  let t = 0;
  const cap = 900;
  while (hp > 0 && t < cap) {
    t += dt;
    phaseElapsed += dt;
    const pre = phases.resolveBossPhase(kind, Math.max(0, hp / maxHp));
    if (shielded && phaseElapsed >= pre.smashIntervalSec) {
      shielded = false;
      if (pre.fromRatio > 0) hp = Math.min(hp, Math.floor(maxHp * pre.fromRatio));
    }
    const res = phases.applyBossDamageWithPhaseFloor({
      kind,
      phase,
      currentHp: hp,
      maxHp,
      rawDamage: dps * dt,
      phaseElapsedSec: phaseElapsed,
    });
    hp = res.nextHp;
    if (res.capped) shielded = true;
    const tr = phases.advanceBossPhaseTransition(phase, kind, Math.max(0, hp / maxHp));
    if (tr.transitionedPhases.length > 0) {
      phase = tr.nextSpec.phase;
      phaseElapsed = 0;
      shielded = false;
    }
  }
  return t;
}

/**
 * A typical account's sustained damage, by minute of the run.
 *
 * Not the base rifle: a weapon's level is fixed for the run, but the squad grows through the gates and
 * the damage multiplier climbs, so a player who is still on the base rifle at minute twelve is not the
 * player the mini-boss band is about. These are the numbers the owner's choice was made against -
 * an M4 at level 4, tier-1 attachments, a squad going from none to three, and the damage gates taken
 * on the way. They are a model, not a measurement, which is why the band is checked as a range.
 */
const TYPICAL_DPS = [
  [0, 214],
  [240, 333],
  [480, 474],
  [720, 529],
  [840, 681],
];
const typicalDpsAt = (sec) => {
  let dps = TYPICAL_DPS[0][1];
  for (const [from, value] of TYPICAL_DPS) if (sec >= from) dps = value;
  return dps;
};

/**
 * The band the owner chose for a mini-boss: a typical account spends this long on one.
 *
 * It starts at the first mini-boss after the curve's hold, not at the first one in the run. His choice
 * on 31 December was explicit that the opening must not change - the curve is untouched to minute four
 * - so the mini-bosses before that are fast on purpose, and judging them by this band would be judging
 * them by a target he did not set for them.
 */
const MINI_MIN_SEC = 15;
const MINI_MAX_SEC = 20;
const MINI_BAND_FROM_WAVE = bossHp.MINI_BOSS_HOLD_TO_WAVE + 1;
const inBand = (row) => row.wave < MINI_BAND_FROM_WAVE || (row.typicalTtk >= MINI_MIN_SEC && row.typicalTtk <= MINI_MAX_SEC);

const RUN_SEC = Number(process.env.RUN_SEC ?? 15 * 60);
const events = clock.bossEventsBetween(0, RUN_SEC);

const rows = events.map((e) => {
  const wave = Math.floor(e.at / clock.ENDLESS_WAVE_SEC) + 1;
  // The kind is part of the question now: a mini-boss has its own curve.
  const hp = bossHp.bossMaxHp({ wave, runMode: 'endless', kind: e.kind });
  const ttk = ttkWithPhases(hp, SOLO_DPS, e.kind);
  const typicalTtk = ttkWithPhases(hp, typicalDpsAt(e.at), e.kind);
  return { at: e.at, kind: e.kind, mark: e.mark, wave, hp, ttk, typicalTtk, typicalDps: typicalDpsAt(e.at) };
});

const label = (e) => (e.kind === 'main' ? `main Mk ${clock.bossMarkLabel(e.mark)}` : `mini #${e.mark}`);

if (!process.argv.includes('--check')) {
  console.log(`base-rifle damage per second modelled: ${SOLO_DPS.toFixed(1)} (no reload, no misses)`);
  console.log(`run length modelled: ${RUN_SEC / 60} min, main-boss budget ${BUDGET_SEC}s\n`);
  console.log('time   boss          wave      hp    base ttk   typical dps   typical ttk');
  for (const r of rows) {
    const band =
      r.kind !== 'mini'
        ? ''
        : r.wave < MINI_BAND_FROM_WAVE
          ? '  opening (unchanged)'
          : inBand(r)
            ? '  in band'
            : '  OUT OF BAND';
    const over = r.kind === 'main' && r.ttk > BUDGET_SEC ? '  OVER' : '';
    console.log(
      `${clock.formatClock(r.at)}  ${label(r).padEnd(12)}  ${String(r.wave).padStart(3)}  ${String(r.hp).padStart(7)}  ` +
        `${r.ttk.toFixed(1).padStart(7)}s  ${String(r.typicalDps).padStart(10)}  ${r.typicalTtk.toFixed(1).padStart(9)}s${band}${over}`
    );
  }
  const mini = rows.filter((r) => r.kind === 'mini');
  const judged = mini.filter((r) => r.wave >= MINI_BAND_FROM_WAVE);
  const ok = judged.filter(inBand);
  console.log(
    `\n${ok.length} of ${judged.length} mini-bosses from wave ${MINI_BAND_FROM_WAVE} on fall in ${MINI_MIN_SEC}-${MINI_MAX_SEC}s ` +
      `for a typical account; the ${mini.length - judged.length} before it are the untouched opening.`
  );
  const over = rows.filter((r) => r.kind === 'main' && r.ttk > BUDGET_SEC);
  console.log(`${over.length} of ${rows.filter((r) => r.kind === 'main').length} main bosses exceed ${BUDGET_SEC}s at ${SOLO_DPS.toFixed(0)} DPS.`);
}

if (process.argv.includes('--check')) {
  const mini = rows.filter((r) => r.kind === 'mini');
  const judged = mini.filter((r) => r.wave >= MINI_BAND_FROM_WAVE);
  const outOfBand = judged.filter((r) => !inBand(r));
  if (outOfBand.length > 0) {
    const worst = outOfBand[0];
    throw new Error(
      `${outOfBand.length} of ${judged.length} mini-bosses from wave ${MINI_BAND_FROM_WAVE} on fall outside ${MINI_MIN_SEC}-${MINI_MAX_SEC}s for a typical account; ` +
        `the first is ${label(worst)} at ${clock.formatClock(worst.at)} (${worst.typicalTtk.toFixed(1)}s at ${worst.typicalDps} dps).`
    );
  }
  console.log(
    `all ${judged.length} mini-bosses from wave ${MINI_BAND_FROM_WAVE} on fall inside ${MINI_MIN_SEC}-${MINI_MAX_SEC}s for a typical account`
  );

  const over = rows.filter((r) => r.kind === 'main' && r.ttk > BUDGET_SEC);
  if (over.length > 0) {
    const worst = over[over.length - 1];
    throw new Error(
      `${over.length} of ${rows.length} bosses need more than ${BUDGET_SEC}s at ${SOLO_DPS.toFixed(0)} DPS; ` +
        `the first is ${label(over[0])} at ${clock.formatClock(over[0].at)} ` +
        `(${over[0].ttk.toFixed(1)}s), the worst ${label(worst)} at ${clock.formatClock(worst.at)} ` +
        `(${worst.ttk.toFixed(1)}s).`
    );
  }
  console.log(`all ${rows.length} bosses fall inside ${BUDGET_SEC}s at ${SOLO_DPS.toFixed(0)} DPS`);
}
