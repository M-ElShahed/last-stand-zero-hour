/**
 * Graphics quality tiers for the 3D games.
 *
 * One place decides how much GPU a device is asked for: pixel ratio, shadows, shadow map size, fog
 * density and how many particles a burst may add. The tier is auto-detected from the device the
 * first time, and a player's explicit choice is stored so it survives reloads.
 *
 * Why a tier and not adaptive-only: the render loop already trims pixel ratio under load, but it
 * cannot turn shadows off or shrink a shadow map mid-run without a visible pop. Choosing up front
 * avoids that, and gives the player a switch when the auto-detect guesses wrong.
 */

export type GraphicsTier = 'low' | 'medium' | 'high';

export interface GraphicsProfile {
  tier: GraphicsTier;
  /** Hard ceiling for devicePixelRatio. The render loop may still go below this under load. */
  dprCap: number;
  shadows: boolean;
  shadowMapSize: number;
  /** Upper bound on live particles; bursts past this are skipped rather than queued. */
  particleBudget: number;
  /** Multiplier on fog density. Denser fog hides distance cheaply on weak devices. */
  fogScale: number;
  antialias: boolean;
}

const STORAGE_KEY = 'ls-graphics-tier';
const CHANGE_EVENT = 'ls-graphics-tier-change';

const PROFILES: Record<GraphicsTier, GraphicsProfile> = {
  low: { tier: 'low', dprCap: 1.25, shadows: false, shadowMapSize: 512, particleBudget: 90, fogScale: 1.25, antialias: false },
  medium: { tier: 'medium', dprCap: 1.6, shadows: true, shadowMapSize: 1024, particleBudget: 160, fogScale: 1.0, antialias: true },
  high: { tier: 'high', dprCap: 2.0, shadows: true, shadowMapSize: 2048, particleBudget: 260, fogScale: 0.9, antialias: true },
};

function readStoredTier(): GraphicsTier | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === 'low' || raw === 'medium' || raw === 'high' ? raw : null;
  } catch {
    return null;
  }
}

/** Device heuristics only - no benchmark, no canvas probe, nothing that costs a frame. */
export function detectGraphicsTier(): GraphicsTier {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return 'medium';
  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 4;
  const dpr = window.devicePixelRatio || 1;

  if (cores <= 4 || memory <= 2) return 'low';
  // Hardware only. A narrow viewport used to exclude a device from the high tier, which was backwards:
  // a 390-wide phone shades roughly a quarter of the fragments a desktop window does, and a full-screen
  // post pass is fill-rate bound, so the small screen makes it cheaper, not dearer. The screen size
  // decided nothing except whether a phone could reach the arm the look was tuned for - it could not.
  if (cores >= 8 && memory >= 6 && dpr >= 2) return 'high';
  return 'medium';
}

export function getGraphicsTier(): GraphicsTier {
  return readStoredTier() ?? detectGraphicsTier();
}

export function setGraphicsTier(tier: GraphicsTier): void {
  try {
    localStorage.setItem(STORAGE_KEY, tier);
  } catch {
    /* storage can be blocked; the session still uses the tier */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: tier }));
  }
}

export function clearGraphicsTierOverride(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignored */
  }
}

export function getGraphicsProfile(tier: GraphicsTier = getGraphicsTier()): GraphicsProfile {
  return PROFILES[tier];
}

export function onGraphicsTierChange(listener: (tier: GraphicsTier) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<GraphicsTier>).detail;
    if (detail === 'low' || detail === 'medium' || detail === 'high') listener(detail);
  };
  window.addEventListener(CHANGE_EVENT, handler);
  return () => window.removeEventListener(CHANGE_EVENT, handler);
}


/**
 * Whether the post-processing pass runs, as the player's own answer.
 *
 * Default on. The guard may drop the pass when a device cannot afford it, but a drop is not allowed to
 * overrule the player: if they turn it back on, it stays on, and a setting that silently re-drops itself
 * is a setting nobody can trust.
 */
const POSTFX_KEY = 'ls.postFx';
const POSTFX_CHANGE_EVENT = 'ls:postfxchange';

/**
 * The stored answer, with its third state kept: null means nobody has said anything and the tier
 * decides, '1' means the player asked for it on a tier that would not have given it, '0' means off.
 *
 * The distinction matters on the low tier: there the pass is not built at all, so a player on a
 * misdetected or genuinely weak phone needs an explicit yes to get one - and the guard is still there
 * to drop it if the frame actually suffers.
 */
export function getPostFxChoice(): boolean | null {
  try {
    const raw = localStorage.getItem(POSTFX_KEY);
    return raw === null ? null : raw === '1';
  } catch {
    return null;
  }
}

export function getPostFxEnabled(): boolean {
  return getPostFxChoice() !== false;
}

export function setPostFxPreference(on: boolean): void {
  try {
    localStorage.setItem(POSTFX_KEY, on ? '1' : '0');
  } catch {
    /* storage can be blocked; the session still uses the choice */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(POSTFX_CHANGE_EVENT, { detail: on }));
  }
}

export function onPostFxPreferenceChange(listener: (on: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => listener((event as CustomEvent<boolean>).detail !== false);
  window.addEventListener(POSTFX_CHANGE_EVENT, handler);
  return () => window.removeEventListener(POSTFX_CHANGE_EVENT, handler);
}
