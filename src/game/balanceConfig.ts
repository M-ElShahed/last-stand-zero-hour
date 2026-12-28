/**
 * Game-side entry point for the shared balance constants.
 *
 * The values live in `src/shared/data/balanceConfig.ts` because the platform
 * profile helpers (upgrade cost) need them too; this re-export keeps the import
 * path used by engine code stable.
 */
export * from '../shared/data/balanceConfig';
