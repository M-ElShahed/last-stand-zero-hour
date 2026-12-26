import * as THREE from 'three';

export interface QualityProfile {
  isMobile: boolean;
  isLowEnd: boolean;
  pixelRatioCap: number;
  shadowMapSize: number;
  shadowsEnabled: boolean;
  antialias: boolean;
}

export function detectQualityProfile(): QualityProfile {
  const width = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency || 4) : 4;
  const isMobile = width < 760;
  const isLowEnd = isMobile && cores <= 4;
  return {
    isMobile,
    isLowEnd,
    pixelRatioCap: isLowEnd ? 1.05 : isMobile ? 1.25 : 1.75,
    shadowMapSize: isLowEnd ? 512 : isMobile ? 1024 : 2048,
    shadowsEnabled: !isLowEnd,
    antialias: !isMobile,
  };
}

/**
 * Smoothly lowers/raises renderer pixel ratio based on sustained frame times
 * so mobile GPUs stay responsive without abrupt quality jumps.
 */
export class AdaptiveQualityScaler {
  private currentRatio: number;
  private readonly minRatio = 0.75;
  private avgDt = 1 / 60;
  private elapsed = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly maxRatio: number) {
    this.currentRatio = Math.min(window.devicePixelRatio || 1, maxRatio);
    this.renderer.setPixelRatio(this.currentRatio);
  }

  public sample(dtSeconds: number): void {
    if (dtSeconds <= 0 || dtSeconds > 0.25) return;
    this.avgDt = this.avgDt * 0.92 + dtSeconds * 0.08;
    this.elapsed += dtSeconds;
    if (this.elapsed < 1.25) return;
    this.elapsed = 0;

    if (this.avgDt > 0.028 && this.currentRatio > this.minRatio) {
      this.currentRatio = Math.max(this.minRatio, Number((this.currentRatio - 0.1).toFixed(2)));
      this.renderer.setPixelRatio(this.currentRatio);
    } else if (this.avgDt < 0.018 && this.currentRatio < this.maxRatio) {
      this.currentRatio = Math.min(this.maxRatio, Number((this.currentRatio + 0.05).toFixed(2)));
      this.renderer.setPixelRatio(this.currentRatio);
    }
  }
}

export interface GameRendererHandle {
  renderer: THREE.WebGLRenderer;
  quality: QualityProfile;
  scaler: AdaptiveQualityScaler;
  resize: () => void;
  dispose: () => void;
}

export interface CreateGameRendererOptions {
  exposure?: number;
  alpha?: boolean;
  onResize?: (width: number, height: number) => void;
}

export function createGameRenderer(
  host: HTMLElement,
  camera: THREE.PerspectiveCamera,
  options: CreateGameRendererOptions = {}
): GameRendererHandle {
  const quality = detectQualityProfile();
  const renderer = new THREE.WebGLRenderer({
    antialias: quality.antialias,
    alpha: options.alpha ?? false,
    powerPreference: 'high-performance',
  });
  renderer.shadowMap.enabled = quality.shadowsEnabled;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = options.exposure ?? 1.12;
  renderer.domElement.style.touchAction = 'none';
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';

  const maxRatio = Math.min(window.devicePixelRatio || 1, quality.pixelRatioCap);
  const scaler = new AdaptiveQualityScaler(renderer, maxRatio);

  const resize = () => {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    options.onResize?.(w, h);
  };

  host.appendChild(renderer.domElement);
  resize();

  const observer = new ResizeObserver(resize);
  observer.observe(host);

  return {
    renderer,
    quality,
    scaler,
    resize,
    dispose: () => {
      observer.disconnect();
      renderer.dispose();
      if (host.contains(renderer.domElement)) {
        host.removeChild(renderer.domElement);
      }
    },
  };
}
