/**
 * Magazine and reload state for the player's weapon.
 *
 * Why this exists: the weapon used to have unlimited ammunition, so the player's kill rate had a hard
 * ceiling and the lane either never filled or could never be recovered - measured at 1.16 and 2.2
 * enemies a second the player took zero damage, at 3.0 both a moving and a standing player died in
 * fifteen seconds. Ammunition puts a rhythm inside that ceiling: the gun cannot service a continuous
 * lane, so where the player spends fire starts to matter.
 *
 * Kept pure and renderer-free so it can be tested and the engine only has to hold the state.
 */

export interface AmmoConfig {
  magazineSize: number;
  reloadSec: number;
}

export interface AmmoState {
  inMagazine: number;
  reloading: boolean;
  reloadRemaining: number;
  reloads: number;
}

export function createAmmoState(config: AmmoConfig): AmmoState {
  return {
    inMagazine: Math.max(1, Math.floor(config.magazineSize)),
    reloading: false,
    reloadRemaining: 0,
    reloads: 0,
  };
}

export function canFire(state: AmmoState): boolean {
  return !state.reloading && state.inMagazine > 0;
}

/** Takes one round. Returns false when the trigger pull cannot fire, without changing state. */
export function consumeRound(state: AmmoState): boolean {
  if (!canFire(state)) return false;
  state.inMagazine -= 1;
  return true;
}

/**
 * Starts a reload. Allowed at any time the magazine is not full and no reload is running, which is
 * what makes reloading early a decision rather than only a punishment for running dry.
 */
export function startReload(state: AmmoState, config: AmmoConfig): boolean {
  if (state.reloading) return false;
  if (state.inMagazine >= Math.max(1, Math.floor(config.magazineSize))) return false;
  state.reloading = true;
  state.reloadRemaining = Math.max(0.05, config.reloadSec);
  return true;
}

/** Advances a reload. Returns true on the frame it completes, so the caller plays a sound once. */
export function tickAmmo(state: AmmoState, config: AmmoConfig, dt: number): boolean {
  if (!state.reloading) return false;
  state.reloadRemaining -= dt;
  if (state.reloadRemaining > 0) return false;
  state.reloading = false;
  state.reloadRemaining = 0;
  state.inMagazine = Math.max(1, Math.floor(config.magazineSize));
  state.reloads += 1;
  return true;
}

/** Rounds left as a 0-1 ratio, for a HUD bar. */
export function ammoRatio(state: AmmoState, config: AmmoConfig): number {
  const size = Math.max(1, Math.floor(config.magazineSize));
  return Math.max(0, Math.min(1, state.inMagazine / size));
}

/**
 * Magazine per weapon. The magazine is sized so a weapon fires for roughly three to four seconds
 * before it runs dry, with a reload long enough to be a real hole in the firing line: the AR keeps
 * 69% of its old continuous fire, the shotgun 61%, which is the room the skill band lives in.
 */
export const AMMO_PROFILES: Record<string, AmmoConfig> = {
  ar_m4: { magazineSize: 24, reloadSec: 1.9 },
  smg_mp5: { magazineSize: 34, reloadSec: 2.0 },
  sg_m870: { magazineSize: 8, reloadSec: 2.4 },
  sr_m24: { magazineSize: 6, reloadSec: 2.2 },
};

export function ammoConfigFor(weaponId: string): AmmoConfig {
  return AMMO_PROFILES[weaponId] || AMMO_PROFILES.ar_m4;
}
