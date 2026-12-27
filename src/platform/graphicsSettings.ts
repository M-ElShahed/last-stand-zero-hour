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
  const narrow = Math.min(window.innerWidth, window.innerHeight) < 420;

  if (cores <= 4 || memory <= 2) return 'low';
  if (cores >= 8 && memory >= 6 && dpr >= 2 && !narrow) return 'high';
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
