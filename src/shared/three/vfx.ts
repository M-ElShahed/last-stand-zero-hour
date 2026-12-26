import * as THREE from 'three';

export interface GateSignOptions {
  width?: number;
  height?: number;
  topColor?: string;
  bottomColor?: string;
  bgColor?: string;
}

/**
 * Generates crisp canvas textures for multiplier/math/status gates across games.
 */
export function createGateSignTexture(
  topText: string,
  bottomText = '',
  options: GateSignOptions = {}
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = options.width ?? 512;
  canvas.height = options.height ?? 256;
  const ctx = canvas.getContext('2d')!;
  if (options.bgColor) {
    ctx.fillStyle = options.bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = 16;

  ctx.fillStyle = options.topColor ?? '#ffffff';
  ctx.font = '900 104px Arial, sans-serif';
  ctx.fillText(topText, canvas.width / 2, bottomText ? canvas.height * 0.43 : canvas.height * 0.5);

  if (bottomText) {
    ctx.fillStyle = options.bottomColor ?? 'rgba(255,255,255,0.92)';
    ctx.font = '800 32px Arial, sans-serif';
    ctx.fillText(bottomText, canvas.width / 2, canvas.height * 0.8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates a ground-aligned pulsing telegraph ring for boss attacks or hazards.
 */
export function createTelegraphRing(radius = 1.6, color = 0xef4444): THREE.Mesh {
  const geo = new THREE.RingGeometry(radius * 0.72, radius, 28);
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.75,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.06;
  return mesh;
}
