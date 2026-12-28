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
