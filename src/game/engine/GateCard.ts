import * as THREE from 'three';
import { heroCardImage } from '../heroCards';
import { GATE_SIGN } from './GateModel';

/**
 * The hero's card on a squad gate: a tall picture mounted over the sign's left half, big enough to
 * tell who it is from across the road. It brightens when the lock breaks.
 */

export const GATE_CARD = { width: 1.56, height: 2.08, x: -0.74, y: 2.5 } as const;

/** Where the sign's own lettering starts, clear of the card. */
export const GATE_CARD_TEXT_LEFT = Math.ceil(
  ((GATE_CARD.x + GATE_CARD.width / 2 + GATE_SIGN.width / 2) / GATE_SIGN.width) * GATE_SIGN.canvasWidth + 14
);

const WIDTH = 306;
const HEIGHT = 408;
// The pictures are low-key, so both are lifted: clear while it is being shot at, brighter once it opens.
const LOCKED = new THREE.Color().setScalar(1.15);
const OPEN = new THREE.Color().setScalar(1.7);
const textures = new Map<string, THREE.CanvasTexture>();

/** One picture per hero and language, painted once and kept. */
function cardTexture(heroId: string, name: string): THREE.CanvasTexture {
  const key = `${heroId}:${name}`;
  const kept = textures.get(key);
  if (kept) return kept;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const paint = () => {
    ctx.fillStyle = '#12161a';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const portrait = heroCardImage(heroId, paint);
    if (portrait) ctx.drawImage(portrait, 0, 0, WIDTH, HEIGHT);
    let size = 72;
    do ctx.font = `bold ${size}px Rajdhani, Cairo, sans-serif`;
    while (ctx.measureText(name).width > WIDTH - 24 && --size > 30);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(name, WIDTH / 2, HEIGHT - 26);
    texture.needsUpdate = true;
  };
  paint();
  textures.set(key, texture);
  return texture;
}

export interface GateCard {
  set(name: string, locked: boolean): void;
}

/** `lit` is the gate's own light, so the card's edge turns with the gate. */
export function buildGateCard(group: THREE.Group, heroId: string, lit: THREE.Material): GateCard {
  const edge = new THREE.Mesh(new THREE.PlaneGeometry(GATE_CARD.width + 0.1, GATE_CARD.height + 0.1), lit);
  edge.position.set(GATE_CARD.x, GATE_CARD.y, 0.28);
  const material = new THREE.MeshBasicMaterial({ toneMapped: false });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(GATE_CARD.width, GATE_CARD.height), material);
  face.position.set(GATE_CARD.x, GATE_CARD.y, 0.3);
  group.add(edge, face);
  return {
    set(name, locked) {
      const map = cardTexture(heroId, name);
      if (material.map !== map) {
        material.map = map;
        material.needsUpdate = true;
      }
      material.color.copy(locked ? LOCKED : OPEN);
    },
  };
}
