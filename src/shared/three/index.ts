export { disposeObjectTree, markSkipDispose, type DisposeOptions } from './dispose';
export {
  AdaptiveQualityScaler,
  createGameRenderer,
  detectQualityProfile,
  type CreateGameRendererOptions,
  type GameRendererHandle,
  type QualityProfile,
} from './renderer';
export {
  sharedAssets,
  type ClonedGltfInstance,
  type LoadAssetOptions,
  type NormalizedGltfAsset,
} from './assetStore';
export {
  CameraShakeController,
  createGateSignTexture,
  createTelegraphRing,
  GroundDecalPool,
  HitStopController,
  ParticleBurstPool,
  type CameraShakeOffset,
  type DecalKind,
  type GateSignOptions,
  type ParticleKind,
  type ParticleSpawnOptions,
} from './vfx';
