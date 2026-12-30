/**
 * Loads a small, dependency-free TypeScript module into Node for the economy
 * tests and the progression simulator.
 *
 * The repo's other scripts transpile a single file; the economy module imports
 * the balance constants, so this helper transpiles each file and rewrites the
 * relative specifier to the already-loaded data URL.
 */
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

function transpile(source) {
  return ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
}

export async function loadBalanceConfig() {
  const src = await readFile(new URL('../src/shared/data/balanceConfig.ts', import.meta.url), 'utf8');
  const url = `data:text/javascript;base64,${Buffer.from(transpile(src)).toString('base64')}`;
  return { module: await import(url), url };
}

export async function loadEconomy(balanceUrl) {
  const src = await readFile(new URL('../src/game/economy.ts', import.meta.url), 'utf8');
  const out = transpile(src).replace(/['"]\.\.\/shared\/data\/balanceConfig['"]/g, JSON.stringify(balanceUrl));
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

export async function loadPlatformData(balanceUrl) {
  const resolvedBalanceUrl = balanceUrl ?? (await loadBalanceConfig()).url;
  const src = await readFile(new URL('../src/shared/data/platformData.ts', import.meta.url), 'utf8');
  const out = transpile(src).replace(/['"]\.\/balanceConfig['"]/g, JSON.stringify(resolvedBalanceUrl));
  const url = `data:text/javascript;base64,${Buffer.from(out).toString('base64')}`;
  return { module: await import(url), url };
}

export async function loadProfileMigration() {
  const { url: balanceUrl } = await loadBalanceConfig();
  const { url: platformUrl } = await loadPlatformData(balanceUrl);
  const src = await readFile(new URL('../src/game/profileMigration.ts', import.meta.url), 'utf8');
  const out = transpile(src)
    .replace(/['"]\.\.\/shared\/data\/balanceConfig['"]/g, JSON.stringify(balanceUrl))
    .replace(/['"]\.\.\/shared\/data\/platformData['"]/g, JSON.stringify(platformUrl));
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

/** The campaign's own city data, so the simulator measures what the game ships. */
export async function loadCampaignCities() {
  const src = await readFile(new URL('../src/game/cities.ts', import.meta.url), 'utf8');
  const url = `data:text/javascript;base64,${Buffer.from(transpile(src)).toString('base64')}`;
  return import(url);
}

export async function loadEconomyBundle() {
  const { module: balance, url } = await loadBalanceConfig();
  const economy = await loadEconomy(url);
  return { balance, economy };
}

/**
 * Loads a TypeScript module *and its relative imports* into Node as data URLs.
 *
 * `loadBalanceConfig` above rewrites one known specifier for the economy pair. A module with a
 * deeper graph - `data.ts` pulls in `cities.ts`, which pulls in the platform data - needs the whole
 * graph walked, so every relative import is resolved (bare specifiers get `.ts`, then `/index.ts`),
 * loaded the same way, and rewritten to the loaded module's data URL. One copy of each file.
 */
const graphCache = new Map();

async function resolveTs(url) {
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

export async function loadTsGraph(rel, fromUrl = import.meta.url) {
  const url = await resolveTs(new URL(rel, fromUrl));
  if (graphCache.has(url.href)) return graphCache.get(url.href);
  const src = await readFile(url, 'utf8');
  const specs = [...src.matchAll(/from\s+['"](\.[^'"]+)['"]/g)].map((m) => m[1]);
  const rewritten = new Map();
  for (const spec of new Set(specs)) {
    const dep = await loadTsGraph(spec, url);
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
  graphCache.set(url.href, entry);
  return entry;
}
