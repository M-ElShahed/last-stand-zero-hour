import * as THREE from 'three';
import { heroCardImage } from '../heroCards';
import { GATE_SIGN } from './GateModel';

/**
 * The hero's card on a squad gate: a picture filling the left of the sign, inside the sign's own frame
 * and exactly as tall, close enough on the face to tell who it is from across the road. It brightens when the lock breaks.
 */

/** The sign's painted frame stays visible round the card. */
const FRAME = 0.075;
const CARD_WIDTH = 1.3;
export const GATE_CARD = {
  width: CARD_WIDTH,
  height: GATE_SIGN.height - FRAME * 2,
  x: -GATE_SIGN.width / 2 + FRAME + CARD_WIDTH / 2,
} as const;

/** Where the sign's own lettering starts, clear of the card. */
export const GATE_CARD_TEXT_LEFT = Math.ceil(
  ((GATE_CARD.x + GATE_CARD.width / 2 + GATE_SIGN.width / 2) / GATE_SIGN.width) * GATE_SIGN.canvasWidth + 14
);

const WIDTH = 306;
const HEIGHT = Math.round((WIDTH * GATE_CARD.height) / GATE_CARD.width);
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
    // Head and shoulders, from the 420x560 picture.
    if (portrait) ctx.drawImage(portrait, 60, 30, 300, (300 * HEIGHT) / WIDTH, 0, 0, WIDTH, HEIGHT);
    const shade = ctx.createLinearGradient(0, HEIGHT - 110, 0, HEIGHT);
    shade.addColorStop(0, 'rgba(0, 0, 0, 0)');
    shade.addColorStop(1, 'rgba(0, 0, 0, 0.85)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, HEIGHT - 110, WIDTH, 110);
    let size = 66;
    do ctx.font = `bold ${size}px Rajdhani, Cairo, sans-serif`;
    while (ctx.measureText(name).width > WIDTH - 24 && --size > 30);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(name, WIDTH / 2, HEIGHT - 22);
    texture.needsUpdate = true;
  };
  paint();
  textures.set(key, texture);
  return texture;
}

export interface GateCard {
  set(heroId: string, name: string, locked: boolean): void;
}

export function buildGateCard(group: THREE.Group): GateCard {
  const material = new THREE.MeshBasicMaterial({ toneMapped: false });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(GATE_CARD.width, GATE_CARD.height), material);
  face.position.set(GATE_CARD.x, GATE_SIGN.y, 0.1);
  group.add(face);
  return {
    set(heroId, name, locked) {
      const map = cardTexture(heroId, name);
      if (material.map !== map) {
        material.map = map;
        material.needsUpdate = true;
      }
      material.color.copy(locked ? LOCKED : OPEN);
    },
  };
}
