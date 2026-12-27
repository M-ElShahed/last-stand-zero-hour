// Lightweight in-memory breadcrumbs + gameplay/performance telemetry (ROADMAP §2C).
const MAX_BREADCRUMBS = 15;
const MAX_GAMEPLAY_EVENTS = 60;
const crumbs: string[] = [];

export function addBreadcrumb(event: string): void {
  const now = new Date();
  const hh = String(now.getUTCHours()).padStart(2, '0');
  const mm = String(now.getUTCMinutes()).padStart(2, '0');
  const ss = String(now.getUTCSeconds()).padStart(2, '0');
  const clean = String(event || '').replace(/\s+/g, ' ').trim().slice(0, 64);
  if (!clean) return;
  crumbs.push(`${hh}:${mm}:${ss} ${clean}`);
  if (crumbs.length > MAX_BREADCRUMBS) {
    crumbs.shift();
  }
}

export function getBreadcrumbsText(): string {
  return crumbs.join(' > ').slice(0, 1200);
}

export function getViewportLabel(): string {
  if (typeof window === 'undefined') return 'unknown';
  return `${window.innerWidth}x${window.innerHeight}`;
}

// ===== Gameplay Telemetry (§2C) =====

export interface CityStartEvent {
  type: 'city_start';
  ts: number;
  cityId: string;
  attemptNumber: number;
  heroCount: number;
  loadoutPower: number;
}

export interface CityDeathEvent {
  type: 'city_death';
  ts: number;
  cityId: string;
  progressPct: number;
  causeOfDeath: string;
  heroCount: number;
  durationSec: number;
  coinsRetained: number;
}

export interface CityClearEvent {
  type: 'city_clear';
  ts: number;
  cityId: string;
  attemptCount: number;
  durationSec: number;
  remainingHpPct: number;
  coinsEarned: number;
}

export interface BossPhaseEvent {
  type: 'boss_phase';
  ts: number;
  cityId: string;
  phase: 1 | 2 | 3;
  atSec: number;
  hpRatio: number;
}

export type GameplayTelemetryEvent =
  | CityStartEvent
  | CityDeathEvent
  | CityClearEvent
  | BossPhaseEvent;

const gameplayEvents: GameplayTelemetryEvent[] = [];

function recordGameplayEvent(ev: GameplayTelemetryEvent): void {
  gameplayEvents.push(ev);
  if (gameplayEvents.length > MAX_GAMEPLAY_EVENTS) {
    gameplayEvents.shift();
  }
}

export function trackCityStart(payload: Omit<CityStartEvent, 'type' | 'ts'>): void {
  recordGameplayEvent({
    type: 'city_start',
    ts: Date.now(),
    cityId: String(payload.cityId).slice(0, 40),
    attemptNumber: Math.max(1, Math.floor(payload.attemptNumber || 1)),
    heroCount: Math.max(1, Math.floor(payload.heroCount || 1)),
    loadoutPower: Math.max(0, Math.round(payload.loadoutPower || 0)),
  });
  addBreadcrumb(`city:start:${payload.cityId}#${payload.attemptNumber}`);
}

export function trackCityDeath(payload: Omit<CityDeathEvent, 'type' | 'ts'>): void {
  const progressPct = Math.max(0, Math.min(100, Math.round(payload.progressPct || 0)));
  recordGameplayEvent({
    type: 'city_death',
    ts: Date.now(),
    cityId: String(payload.cityId).slice(0, 40),
    progressPct,
    causeOfDeath: String(payload.causeOfDeath || 'unknown').slice(0, 40),
    heroCount: Math.max(1, Math.floor(payload.heroCount || 1)),
    durationSec: Math.max(0, Math.round(payload.durationSec || 0)),
    coinsRetained: Math.max(0, Math.round(payload.coinsRetained || 0)),
  });
  addBreadcrumb(`city:death:${payload.cityId}:${progressPct}%`);
}

export function trackCityClear(payload: Omit<CityClearEvent, 'type' | 'ts'>): void {
  recordGameplayEvent({
    type: 'city_clear',
    ts: Date.now(),
    cityId: String(payload.cityId).slice(0, 40),
    attemptCount: Math.max(1, Math.floor(payload.attemptCount || 1)),
    durationSec: Math.max(0, Math.round(payload.durationSec || 0)),
    remainingHpPct: Math.max(0, Math.min(100, Math.round(payload.remainingHpPct || 0))),
    coinsEarned: Math.max(0, Math.round(payload.coinsEarned || 0)),
  });
  addBreadcrumb(`city:clear:${payload.cityId}#${payload.attemptCount}`);
}

export function trackBossPhase(payload: Omit<BossPhaseEvent, 'type' | 'ts'>): void {
  const hpRatio = Math.max(0, Math.min(1, Number((payload.hpRatio || 0).toFixed(3))));
  recordGameplayEvent({
    type: 'boss_phase',
    ts: Date.now(),
    cityId: String(payload.cityId).slice(0, 40),
    phase: payload.phase,
    atSec: Number((payload.atSec || 0).toFixed(2)),
    hpRatio,
  });
  addBreadcrumb(`boss:phase${payload.phase}:${payload.cityId}`);
}

export function getGameplayEvents(): GameplayTelemetryEvent[] {
  return gameplayEvents.slice();
}

export function clearGameplayEvents(): void {
  gameplayEvents.length = 0;
}

// ===== Performance Telemetry (p50/p10 FPS & Asset Load Timing) =====

export interface FpsSummary {
  sampleCount: number;
  p50Fps: number;
  p10Fps: number;
  avgFps: number;
}

export interface AssetLoadMetric {
  packId: string;
  durationMs: number;
  cacheHit: boolean;
  ts: number;
}

/**
 * Zero-allocation frame-time sampler computing p50 and p10 FPS over a ring buffer.
 */
export class FpsSampler {
  private readonly samples: Float32Array;
  private readonly scratch: number[] = [];
  private count = 0;
  private cursor = 0;

  constructor(capacity = 180) {
    this.samples = new Float32Array(Math.max(10, capacity));
  }

  public recordFrameDt(dtSec: number): void {
    if (!Number.isFinite(dtSec) || dtSec <= 0.001 || dtSec > 1.0) return;
    const fps = 1 / dtSec;
    this.samples[this.cursor] = fps > 240 ? 240 : fps;
    this.cursor = (this.cursor + 1) % this.samples.length;
    if (this.count < this.samples.length) this.count += 1;
  }

  public getSummary(): FpsSummary {
    if (this.count === 0) {
      return { sampleCount: 0, p50Fps: 0, p10Fps: 0, avgFps: 0 };
    }
    this.scratch.length = this.count;
    let sum = 0;
    for (let i = 0; i < this.count; i++) {
      const v = this.samples[i];
      this.scratch[i] = v;
      sum += v;
    }
    this.scratch.sort((a, b) => a - b);
    const p10Idx = Math.max(0, Math.floor(this.count * 0.1));
    const p50Idx = Math.max(0, Math.floor(this.count * 0.5));
    return {
      sampleCount: this.count,
      p50Fps: Math.round(this.scratch[p50Idx]),
      p10Fps: Math.round(this.scratch[p10Idx]),
      avgFps: Math.round(sum / this.count),
    };
  }

  public reset(): void {
    this.count = 0;
    this.cursor = 0;
  }
}

const assetLoadMetrics: AssetLoadMetric[] = [];
let latestFpsSummary: FpsSummary = { sampleCount: 0, p50Fps: 0, p10Fps: 0, avgFps: 0 };

export function trackAssetLoad(packId: string, durationMs: number, cacheHit: boolean): void {
  assetLoadMetrics.push({
    packId: String(packId).slice(0, 40),
    durationMs: Math.max(0, Math.round(durationMs)),
    cacheHit: Boolean(cacheHit),
    ts: Date.now(),
  });
  if (assetLoadMetrics.length > 20) {
    assetLoadMetrics.shift();
  }
}

export function reportFpsSummary(summary: FpsSummary): void {
  latestFpsSummary = {
    sampleCount: summary.sampleCount,
    p50Fps: summary.p50Fps,
    p10Fps: summary.p10Fps,
    avgFps: summary.avgFps,
  };
}

export function getPerformanceSnapshot(): {
  fps: FpsSummary;
  assetLoads: AssetLoadMetric[];
  viewport: string;
} {
  return {
    fps: { ...latestFpsSummary },
    assetLoads: assetLoadMetrics.slice(),
    viewport: getViewportLabel(),
  };
}
